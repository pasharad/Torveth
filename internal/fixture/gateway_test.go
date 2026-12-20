package fixture

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/temporal"
	"google.golang.org/grpc"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
)

type advertisedWorker struct {
	pb.RuntimeWorkerClient
	caps     *pb.CapabilitiesResponse
	manifest *pb.Manifest
}

func (w advertisedWorker) Capabilities(context.Context, *pb.CapabilitiesRequest, ...grpc.CallOption) (*pb.CapabilitiesResponse, error) {
	return w.caps, nil
}
func (w advertisedWorker) GetManifest(context.Context, *pb.ComponentRef, ...grpc.CallOption) (*pb.Manifest, error) {
	return w.manifest, nil
}

func TestRejectIncompatibleRoutes(t *testing.T) {
	_, err := ResolveRoute("unknown")
	require.Error(t, err)
	for _, name := range []string{"worker", "digest", "language", "feature", "version", "descriptor"} {
		t.Run(name, func(t *testing.T) {
			route, err := ResolveRoute("eino")
			require.NoError(t, err)
			agent, err := contracts.Resolve("eino")
			require.NoError(t, err)
			req := &pb.ExecuteRequest{ProtocolVersion: &pb.ProtocolVersion{Major: 1}}
			caps := &pb.CapabilitiesResponse{Languages: []string{"go"}, Features: agent.Required, Versions: []*pb.ProtocolVersion{req.ProtocolVersion}}
			g := Gateway{Route: route, Client: advertisedWorker{caps: caps, manifest: agent.Manifest}}
			switch name {
			case "worker":
				g.Route = nil
			case "digest":
				route.Digest = "changed"
			case "language":
				caps.Languages = []string{"python"}
			case "feature":
				caps.Features = []string{"structured-output"}
			case "version":
				caps.Versions = nil
			case "descriptor":
				agent.Manifest.DescriptorJson = []byte(`{}`)
			}
			err = g.negotiate(t.Context(), route, req)
			var failure *temporal.ApplicationError
			require.ErrorAs(t, err, &failure)
			require.True(t, failure.NonRetryable())
		})
	}
}
