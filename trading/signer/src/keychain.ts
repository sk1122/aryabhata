import { toHex } from "viem"
import { english, generateMnemonic, mnemonicToAccount, privateKeyToAccount } from "viem/accounts"

/**
 * The trading key in the OS keychain (macOS Keychain, libsecret, Windows Credential Manager). The TUI
 * writes it when the trader creates or imports a wallet; the wallet module reads it to sign. It is never
 * written to a file, logged, or given to the agent.
 */

// ARYABHATA_KEYCHAIN points checks at a scratch entry, never the trader's real one.
const SERVICE = process.env.ARYABHATA_KEYCHAIN ?? "aryabhata.polymarket"
type Hex = `0x${string}`

/** The stored private key, or undefined when no wallet is set up. */
export async function storedKey(): Promise<Hex | undefined> {
  const value = await Bun.secrets.get({ service: SERVICE, name: "signer" })
  return value ? (value as Hex) : undefined
}

/** The signing address of the stored key, without exposing the key. */
export async function storedAddress() {
  const key = await storedKey()
  return key ? privateKeyToAccount(key).address : undefined
}

/**
 * Saves a private key (64 hex characters) or a seed phrase (12 or 24 words, first account) and returns
 * its address. Throws a plain message, never echoing what was typed.
 */
export async function importKey(secret: string) {
  const key = toKey(secret.trim())
  await Bun.secrets.set({ service: SERVICE, name: "signer", value: key })
  return privateKeyToAccount(key).address
}

/** Makes a new key from a fresh seed phrase, saves it, and returns the address and the phrase to write down. */
export async function createKey() {
  const phrase = generateMnemonic(english)
  const key = toKey(phrase)
  await Bun.secrets.set({ service: SERVICE, name: "signer", value: key })
  return { address: privateKeyToAccount(key).address, phrase }
}

export async function forgetKey() {
  await Bun.secrets.delete({ service: SERVICE, name: "signer" })
  await Bun.secrets.delete({ service: SERVICE, name: "builder" })
}

/** A Builder API key, needed once to deploy a new wallet. */
export interface BuilderKey {
  key: string
  secret: string
  passphrase: string
}

export async function saveBuilderKey(builder: BuilderKey) {
  await Bun.secrets.set({ service: SERVICE, name: "builder", value: JSON.stringify(builder) })
}

export async function storedBuilderKey(): Promise<BuilderKey | undefined> {
  const value = await Bun.secrets.get({ service: SERVICE, name: "builder" })
  return value ? (JSON.parse(value) as BuilderKey) : undefined
}

function toKey(secret: string): Hex {
  const words = secret.split(/\s+/).filter(Boolean)
  if (words.length === 12 || words.length === 24) {
    const key = mnemonicToAccount(words.join(" ").toLowerCase()).getHdKey().privateKey
    if (!key) throw new Error("That seed phrase gave no key.")
    return toHex(key)
  }
  const hex = secret.startsWith("0x") ? secret : `0x${secret}`
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new Error("That is not a private key (64 hex characters) or a seed phrase (12 or 24 words).")
  return hex.toLowerCase() as Hex
}
