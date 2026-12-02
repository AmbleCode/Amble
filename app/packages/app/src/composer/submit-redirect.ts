/**
 * Thrown from a composer's `beforeSubmit` when the message was handed to another owner (for
 * example an `@Bot` mention). The submit stops quietly: no chat is created and no error is shown.
 */
export class ComposerSubmitRedirected extends Error {
  constructor() {
    super("COMPOSER_SUBMIT_REDIRECTED");
    this.name = "ComposerSubmitRedirected";
  }
}
