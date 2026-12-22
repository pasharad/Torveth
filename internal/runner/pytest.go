package runner

import (
	"context"
	_ "embed"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
)

//go:embed test_status.py
var suite []byte

// Run only the compiled-in assertion. No response body, runner credential,
// repository plugins, user scripts or environment secrets enter this child.
func (r *Runner) pytest(ctx context.Context, actual int) error {
	dir, err := os.MkdirTemp("", "torveth-pytest-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	python, err := filepath.Abs(r.Python)
	if err != nil {
		return err
	}
	if err = os.WriteFile(filepath.Join(dir, "test_status.py"), suite, 0600); err != nil {
		return err
	}
	cmd := exec.CommandContext(ctx, python, "-IB", "-m", "pytest", "-c", os.DevNull, "--noconftest", "-p", "no:cacheprovider", "-q", "test_status.py")
	cmd.Dir = dir
	cmd.Env = []string{"HOME=" + dir, "PYTEST_DISABLE_PLUGIN_AUTOLOAD=1", "TORVETH_OBSERVED_STATUS=" + strconv.Itoa(actual)}
	err = cmd.Run()
	var exit *exec.ExitError
	if (actual == 200 && err == nil) || (actual != 200 && errors.As(err, &exit) && exit.ExitCode() == 1) {
		return nil
	}
	return errors.New("pytest did not confirm the observation")
}
