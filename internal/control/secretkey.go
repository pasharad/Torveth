package control

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Credential encryption keys live outside PostgreSQL. Resolution order:
//  1. TORVETH_CREDENTIAL_KEY — base64-encoded 32-byte key.
//  2. TORVETH_CREDENTIAL_KEY_FILE — path to a 32-byte key (raw or base64).
//     The local launcher points this at a 0600 file it generates once.
//  3. Default local file: $TORVETH_LOCAL_DIR/credential.key, else
//     bin/manual/credential.key relative to the working directory.
//
// Missing files in cases 2–3 are generated (32 random bytes, 0600, never
// overwritten). Losing the key means credentials cannot be decrypted and
// must be recreated; there is no recovery path by design.

func decodeKeyMaterial(raw []byte) ([]byte, bool) {
	s := strings.TrimSpace(string(raw))
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if b, err := enc.DecodeString(s); err == nil && len(b) == 32 {
			return b, true
		}
	}
	if len(raw) == 32 {
		return raw, true
	}
	return nil, false
}

func credentialKeyPath() string {
	if p := os.Getenv("TORVETH_CREDENTIAL_KEY_FILE"); p != "" {
		return p
	}
	if d := os.Getenv("TORVETH_LOCAL_DIR"); d != "" {
		return filepath.Join(d, "credential.key")
	}
	return filepath.Join("bin", "manual", "credential.key")
}

func (s *Store) credentialKey() ([]byte, error) {
	if v := os.Getenv("TORVETH_CREDENTIAL_KEY"); v != "" {
		if key, ok := decodeKeyMaterial([]byte(v)); ok {
			return key, nil
		}
		return nil, errors.New("TORVETH_CREDENTIAL_KEY must be base64-encoded 32 bytes")
	}
	path := credentialKeyPath()
	if raw, err := os.ReadFile(path); err == nil {
		if key, ok := decodeKeyMaterial(raw); ok {
			return key, nil
		}
		return nil, fmt.Errorf("credential key file %s does not contain a 32-byte key", path)
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("create credential key directory: %w", err)
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		// Lost a race with another process: read the winner's key.
		if raw, rerr := os.ReadFile(path); rerr == nil {
			if existing, ok := decodeKeyMaterial(raw); ok {
				return existing, nil
			}
		}
		return nil, fmt.Errorf("create credential key file %s: %w", path, err)
	}
	if _, err := f.WriteString(base64.StdEncoding.EncodeToString(key)); err != nil {
		f.Close()
		return nil, fmt.Errorf("write credential key file: %w", err)
	}
	if err := f.Close(); err != nil {
		return nil, fmt.Errorf("write credential key file: %w", err)
	}
	return key, nil
}

func credentialAAD(workspace, id string) []byte {
	return []byte(workspace + "|" + id)
}

func encryptSecret(key []byte, workspace, id string, plaintext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, credentialAAD(workspace, id)), nil
}

func decryptSecret(key []byte, workspace, id string, ciphertext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(ciphertext) < gcm.NonceSize() {
		return nil, errors.New("credential ciphertext is truncated")
	}
	nonce, sealed := ciphertext[:gcm.NonceSize()], ciphertext[gcm.NonceSize():]
	return gcm.Open(nil, nonce, sealed, credentialAAD(workspace, id))
}

var errCredentialKey = errors.New("credential cannot be decrypted; check the credential key configuration (TORVETH_CREDENTIAL_KEY or the key file) — if the key was lost, recreate the credential")
