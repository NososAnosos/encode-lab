"""Authenticated encryption (AEAD) helper for Encode Lab."""
import base64
import json
import secrets
import sys

AEAD_KEY_BYTES = {
    "aes128gcm": 16,
    "aes256gcm": 32,
    "chacha20poly1305": 32,
}


def run_aead(codec, text, key_hex, aad_text, decrypt):
    try:
        from cryptography.exceptions import InvalidTag
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305
    except ImportError:
        raise ValueError("Install python-cryptography to use authenticated ciphers.") from None

    if codec not in AEAD_KEY_BYTES:
        raise ValueError(f"Unknown AEAD cipher: {codec}")

    key_size = AEAD_KEY_BYTES[codec]
    clean_key = "".join((key_hex or "").split())
    try:
        key = bytes.fromhex(clean_key)
    except ValueError:
        raise ValueError("Enter the key as hexadecimal bytes.") from None
    if len(key) != key_size:
        raise ValueError(f"Enter a {key_size}-byte key ({2 * key_size} hex digits).")

    cipher = ChaCha20Poly1305(key) if codec == "chacha20poly1305" else AESGCM(key)
    aad = (aad_text or "").encode("utf-8")

    if decrypt:
        try:
            payload = base64.b64decode("".join(text.split()), validate=True)
        except Exception:
            raise ValueError("Expected valid Base64 ciphertext containing nonce + ciphertext + tag.") from None
        if len(payload) < 28:
            raise ValueError("Expected a Base64 payload containing the 12-byte nonce and 16-byte tag.")
        try:
            return cipher.decrypt(payload[:12], payload[12:], aad).decode("utf-8")
        except InvalidTag:
            raise ValueError("Authentication failed. Check the key, associated data, and ciphertext.") from None
        except UnicodeDecodeError:
            raise ValueError("Decrypted bytes are not valid UTF-8 text.") from None

    nonce = secrets.token_bytes(12)
    payload = nonce + cipher.encrypt(nonce, text.encode("utf-8"), aad)
    return base64.b64encode(payload).decode("ascii")


def main():
    try:
        raw = sys.stdin.buffer.readline()
        req = json.loads(raw)
        mode = req.get("mode", "encode")
        codec = req.get("codec", "")
        if mode == "key":
            if codec not in AEAD_KEY_BYTES:
                raise ValueError(f"Unknown AEAD cipher: {codec}")
            resp = {"key": secrets.token_hex(AEAD_KEY_BYTES[codec])}
        else:
            val = run_aead(
                codec=codec,
                text=req.get("value", ""),
                key_hex=req.get("key", ""),
                aad_text=req.get("aad", ""),
                decrypt=(mode == "decode"),
            )
            resp = {"value": val}
    except (ValueError, KeyError, json.JSONDecodeError) as err:
        resp = {"error": str(err)}
    except Exception as err:
        resp = {"error": str(err)}
    sys.stdout.write(json.dumps(resp) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
