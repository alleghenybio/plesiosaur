// Refusals for malformed commands. Messages name IDs and argument names only, never structures.

export class CommandError extends Error {
  /**
   * @param {'unknown-op' | 'bad-args' | 'unknown-atom' | 'unknown-bond' | 'parse' | 'too-large' | 'unsupported' | 'not-stereo' | 'stereo-change' | 'bad-map' | 'stereo-differs'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
