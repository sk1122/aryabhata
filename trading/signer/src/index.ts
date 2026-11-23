/**
 * The trading wallet: the key lives in the OS keychain and Aryabhata signs with it directly.
 * `@aryabhata/signer/keychain` (create, import, forget) has no Polymarket SDK, so the TUI can load it.
 */
export { cancelOrder, DEFAULT_CAPS, openOrders, placeOrder, reconnect, walletStatus, type Caps, type OpenOrder, type WalletOrder, type WalletStatus } from "./wallet"
