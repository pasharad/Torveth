package runner

import (
	"bytes"
	"context"
	_ "embed"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
)

//go:embed render.py
var renderScript []byte

func (r *Runner) render(ctx context.Context, page []byte, status int) ([]byte, error) {
	dir, err := os.MkdirTemp("", "torveth-browser-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	python, err := filepath.Abs(r.Python)
	if err != nil {
		return nil, err
	}
	cmd := exec.CommandContext(ctx, python, "-IB", "-c", string(renderScript), strconv.Itoa(status))
	cmd.Dir = dir
	cmd.Env = []string{"HOME=" + dir, "PATH=/usr/bin:/bin", "TMPDIR=" + dir}
	cmd.Stdin = bytes.NewReader(page)
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err = cmd.Start(); err != nil {
		return nil, err
	}
	png, err := io.ReadAll(io.LimitReader(out, 524289))
	out.Close()
	waitErr := cmd.Wait()
	if err != nil || waitErr != nil || len(png) > 524288 || !bytes.HasPrefix(png, []byte("\x89PNG\r\n\x1a\n")) {
		return nil, errors.New("browser capture failed")
	}
	return png, nil
}
