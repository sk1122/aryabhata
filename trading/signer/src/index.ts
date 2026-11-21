/**
 * Signer: a separate Bun process and the only code that can read trading keys.
 * Takes order intents over a local socket, shows its own confirmation, enforces
 * its own hard caps, returns signatures. Not used until live trading (phase 4).
 */
export const SIGNER_SOCKET = "aryabhata-signer.sock"
