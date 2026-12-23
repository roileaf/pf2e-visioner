// socketlib's message format, kept so clients that haven't reloaded since 8.18.2 still understand ours.
const TYPE = { COMMAND: 0, REQUEST: 1, RESULT: 3, EXCEPTION: 4, UNREGISTERED: 5 };
const RECIPIENT = { ONE_GM: 0, ALL_GMS: 1, EVERYONE: 2 };

/**
 * Runs named handlers on other clients over Foundry's own module socket.
 * Handlers are called with `this.socketdata.userId` set to the user who asked.
 */
export class ModuleSocket {
  handlers = new Map();
  pending = new Map();

  constructor(
    moduleId,
    {
      game = globalThis.game,
      onUserConnected = (callback) => Hooks.on('userConnected', callback),
    } = {},
  ) {
    this.game = game;
    this.moduleId = moduleId;
    this.channel = `module.${moduleId}`;
    // Foundry's server supplies senderId, so unlike the message it can't be forged by a player.
    game.socket.on(this.channel, (message, senderId) => this.#receive(message, senderId));
    onUserConnected((user, connected) => {
      if (!connected) this.#rejectRequestsTo(user.id);
    });
  }

  register(name, handler) {
    this.handlers.set(name, handler);
  }

  /** Run a handler on the active GM's client (or here, for a GM) and return its result. */
  async executeAsGM(name, ...args) {
    if (this.game.user.isGM) return this.#call(name, args, this.game.user.id);

    const gm = this.game.users.activeGM;
    if (!gm) throw new Error(`Cannot run '${name}': no GM is connected`);

    const id = foundry.utils.randomID();
    const answer = new Promise((resolve, reject) =>
      this.pending.set(id, { name, gmId: gm.id, resolve, reject }),
    );
    this.#emit({ handlerName: name, args, recipient: RECIPIENT.ONE_GM, id, type: TYPE.REQUEST });
    return answer;
  }

  /** Run a handler on every connected client, this one included. */
  async executeForEveryone(name, ...args) {
    this.#send(name, args, RECIPIENT.EVERYONE);
    await this.#call(name, args, this.game.user.id);
  }

  async executeForOtherGMs(name, ...args) {
    this.#send(name, args, RECIPIENT.ALL_GMS);
  }

  /** Run a handler for the given user ids, which may include this user. */
  async executeForUsers(name, userIds, ...args) {
    const others = userIds.filter((id) => id !== this.game.user.id);
    if (others.length) this.#send(name, args, others);
    if (others.length < userIds.length) await this.#call(name, args, this.game.user.id);
  }

  #send(name, args, recipient) {
    this.#emit({ handlerName: name, args, recipient, type: TYPE.COMMAND });
  }

  #emit(message) {
    this.game.socket.emit(this.channel, message);
  }

  #call(name, args, userId) {
    return this.handlers.get(name).call({ socketdata: { userId } }, ...args);
  }

  #receive(message, senderId) {
    if (message?.type === TYPE.COMMAND || message?.type === TYPE.REQUEST) {
      return this.#run(message, senderId);
    }
    this.#settle(message, senderId);
  }

  #isForUs(recipient) {
    if (Array.isArray(recipient)) return recipient.includes(this.game.user.id);
    if (recipient === RECIPIENT.ONE_GM) return !!this.game.users.activeGM?.isSelf;
    if (recipient === RECIPIENT.ALL_GMS) return this.game.user.isGM;
    return recipient === RECIPIENT.EVERYONE;
  }

  async #run({ handlerName, args, recipient, id, type }, senderId) {
    if (!Array.isArray(args) || !this.#isForUs(recipient)) return;

    const respond = (response) => {
      if (type === TYPE.REQUEST) this.#emit({ id, ...response });
    };
    if (!this.handlers.has(handlerName)) {
      return respond({ type: TYPE.UNREGISTERED, userId: this.game.user.id });
    }

    try {
      respond({ result: await this.#call(handlerName, args, senderId), type: TYPE.RESULT });
    } catch (error) {
      console.error(`[${this.moduleId}] '${handlerName}' failed:`, error);
      respond({ type: TYPE.EXCEPTION, userId: this.game.user.id });
    }
  }

  #settle(message, senderId) {
    const request = this.pending.get(message?.id);
    if (!request || !this.game.users.get(senderId)?.isGM) return;
    this.pending.delete(message.id);

    if (message.type === TYPE.RESULT) request.resolve(message.result);
    else if (message.type === TYPE.UNREGISTERED) {
      request.reject(new Error(`The GM's client doesn't support '${request.name}'`));
    } else {
      request.reject(new Error(`'${request.name}' failed on the GM's client; see their console`));
    }
  }

  #rejectRequestsTo(userId) {
    for (const [id, request] of this.pending) {
      if (request.gmId !== userId) continue;
      this.pending.delete(id);
      request.reject(new Error(`The GM disconnected before answering '${request.name}'`));
    }
  }
}
