package control

import (
	"bytes"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
)

func TestCredentialKeyEnvPrecedence(t *testing.T) {
	want := bytes.Repeat([]byte{7}, 32)
	t.Setenv("TORVETH_CREDENTIAL_KEY", base64.StdEncoding.EncodeToString(want))
	missing := filepath.Join(t.TempDir(), "credential.key")
	t.Setenv("TORVETH_CREDENTIAL_KEY_FILE", missing)
	got, err := (&Store{}).credentialKey()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatal("env key was not used")
	}
	if _, err := os.Stat(missing); !os.IsNotExist(err) {
		t.Fatal("env precedence must not create the key file")
	}
}

func TestCredentialKeyFileGeneration(t *testing.T) {
	t.Setenv("TORVETH_CREDENTIAL_KEY", "")
	path := filepath.Join(t.TempDir(), "sub", "credential.key")
	t.Setenv("TORVETH_CREDENTIAL_KEY_FILE", path)
	s := &Store{}
	first, err := s.credentialKey()
	if err != nil {
		t.Fatal(err)
	}
	if len(first) != 32 {
		t.Fatalf("key length = %d", len(first))
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("key file mode = %v, want 0600", info.Mode().Perm())
	}
	before, _ := os.ReadFile(path)
	second, err := s.credentialKey()
	if err != nil {
		t.Fatal(err)
	}
	after, _ := os.ReadFile(path)
	if !bytes.Equal(first, second) || !bytes.Equal(before, after) {
		t.Fatal("existing key file was overwritten")
	}
}

func TestSecretEncryptDecrypt(t *testing.T) {
	key := bytes.Repeat([]byte{3}, 32)
	ws, id := "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
	sealed, err := encryptSecret(key, ws, id, []byte("super-secret"))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(sealed, []byte("super-secret")) {
		t.Fatal("ciphertext contains plaintext")
	}
	plain, err := decryptSecret(key, ws, id, sealed)
	if err != nil || string(plain) != "super-secret" {
		t.Fatalf("decrypt = %q, %v", plain, err)
	}
	if _, err := decryptSecret(key, ws, "33333333-3333-3333-3333-333333333333", sealed); err == nil {
		t.Fatal("wrong AAD (credential id) decrypted successfully")
	}
	tampered := append([]byte{}, sealed...)
	tampered[len(tampered)-1] ^= 1
	if _, err := decryptSecret(key, ws, id, tampered); err == nil {
		t.Fatal("tampered ciphertext decrypted successfully")
	}
	if _, err := decryptSecret(bytes.Repeat([]byte{4}, 32), ws, id, sealed); err == nil {
		t.Fatal("wrong key decrypted successfully")
	}
}
