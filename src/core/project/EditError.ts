/** A change that was refused, with a message that can be shown to the user as it is. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}
