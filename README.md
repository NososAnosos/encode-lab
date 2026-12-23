# Encode Lab

A fast, offline desktop workbench for encoding, decoding, classical & authenticated ciphers, hashing, inspection, auto-detection, and multi-step transform pipelines — built with [Quickshell](https://quickshell.outfoxxed.me/) and Qt Quick.

Runs both as a standalone floating utility (`encode-lab`) and as an [Omarchy](https://omarchy.org/) shell overlay plugin (`nosos.encoding`).

![Encode Lab screenshot](assets/screenshot.png)

## Features

- **41 built-in transforms** across 6 categories (38 pure-JS synchronous/chainable codecs + 3 authenticated AEAD ciphers).
- **Instant filtering & navigation**: Category tabs + `Ctrl+K` quick filter with per-codec options remembered during your session.
- **Auto-Detect ("Magic")**: Heuristically identifies Base64/Base64URL, JWT, JSON, Hex, Binary, Decimal, Octal, URL, HTML entities, Unicode escapes, Quoted-Printable, Punycode, Morse, Base32, and ROT13, with one-click jump into the detected mode.
- **Chain / Pipeline Mode (`Ctrl+P`)**: Stack multiple transforms in sequence (e.g., `ROT13 → Base64URL → URL`), edit per-step parameters, toggle/reorder steps, and invert the entire pipeline in one click with **Reverse Chain ⇄**.
- **Authenticated Encryption (AEAD)**: Encrypt and decrypt with `AES-128-GCM`, `AES-256-GCM`, or `ChaCha20-Poly1305` (random 12-byte nonce + 16-byte authentication tag, optional AAD, and one-click random hex key generation).
- **Live UTF-8 metrics**: Real-time character and UTF-8 byte counts for both input and output panes.

## Supported Modes

| Category | Modes |
|---|---|
| **Base & Bytes** | `Base64` (standard / URL-safe, padding toggle), `Base64URL`, `Base32` (RFC 4648 & Base32Hex), `Base36` (UTF-8 bytes & decimal integer), `Base58`, `Base62` (bytes & integer), `Base85` (ASCII85 & RFC 1924), `Hex` (` `, none, `\x`, `0x`, `:`), `Binary`, `Decimal`, `Octal` |
| **Web & Escapes** | `URL` (Component, Form `+`, All Bytes `%XX`, Double `%25XX`), `HTML` (Named, Decimal `&#N;`, Hex `&#xH;`), `Unicode` (`\uXXXX`, `\u{X}`, `U+XXXX`, Keep ASCII), `JS / C Escape`, `Quoted-Printable`, `Punycode` (RFC 3492 IDNA), `JSON` (Pretty / Minify / Sort Keys / JSON String) |
| **Ciphers** | `ROT13`, `ROT47`, `Caesar` (shift `1–25` + brute-force all 25 shifts), `Atbash`, `Baconian`, `Rail Fence`, `Substitution` (monoalphabetic), `Affine`, `Vigenère`, `Gronsfeld`, `Beaufort`, `Autokey`, `Columnar` transposition, `Playfair`, `Bifid`, `Morse` |
| **Authenticated (AEAD)** | `AES-128-GCM`, `AES-256-GCM`, `ChaCha20-Poly1305` *(Base64 `nonce \|\| ciphertext \|\| tag`, optional AAD)* |
| **Bitwise & Hash** | `XOR` (Text/Hex key + Text/Hex I/O), `Hashes` (`CRC32`, `MD5`, `SHA-1`, `SHA-256`, `SHA-512` — all-at-once or single) |
| **Inspect** | `JWT` (header, payload, `exp`/`iat`/`nbf`, signature info), `Auto-Detect` ("Magic") |

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` | Filter codecs (or search steps in Chain mode) |
| `Ctrl+P` | Toggle Single / Chain mode |
| `Ctrl+Shift+S` | Swap Input and Output buffers (and invert direction/chain) |
| `Ctrl+Enter` | Run Encrypt / Decrypt in Authenticated (AEAD) mode |
| `Ctrl+Shift+C` | Copy output to clipboard |
| `Ctrl+L` | Clear input |
| `Esc` | Close window |

## Requirements

- [Quickshell](https://quickshell.outfoxxed.me/) (Qt 6 / QtQuick)
- *(Optional)* Python 3 + `cryptography` (`python-cryptography` on Arch Linux) for `AES-128-GCM`, `AES-256-GCM`, and `ChaCha20-Poly1305`
- *(Optional)* Node.js to run the codec test suite

## Installation & Usage

### Run standalone (without installing)

```bash
git clone https://github.com/NososAnosos/encode-lab.git
cd encode-lab
quickshell -p shell.qml
```

### Install launcher, desktop entry & Omarchy overlay plugin

```bash
./install.sh
```

This installs:
- `~/.config/omarchy/plugins/nosos.encoding/` — Omarchy shell overlay plugin (validated via `omarchy plugin validate` when available)
- `~/.local/bin/encode-lab` — CLI launcher
- `~/.local/share/applications/encode-lab.desktop` — App launcher entry

## Testing

```bash
node tests/test_codecs.js
```

Verifies all 41 codecs, UTF-8 / astral Unicode round-trips, RFC/NIST hash vectors (cross-checked against Node's `crypto` module), AEAD encryption/authentication via `plugin/aead.py`, Auto-Detect heuristics, and pipeline reversal.

## Project Structure

```text
encode-lab/
├── assets/
│   └── screenshot.png       # Application screenshot
├── plugin/
│   ├── EncodingLab.qml      # Quickshell / Qt Quick UI (Single, Auto-Detect, Chain, AEAD)
│   ├── codecs.js            # Pure-JS codec engine, hashes, auto-detect, and pipeline runner
│   ├── aead.py              # Python AEAD worker (AES-GCM & ChaCha20-Poly1305)
│   └── manifest.json        # Omarchy overlay plugin manifest
├── tests/
│   └── test_codecs.js       # Node.js unit & integration test suite
├── install.sh               # Installs Omarchy plugin, CLI launcher, and .desktop entry
└── shell.qml                # Standalone Quickshell entrypoint
```
