package contracts_test

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/bufbuild/protocompile"
	"google.golang.org/protobuf/encoding/prototext"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/dynamicpb"
)

func TestExecutionFixtures(t *testing.T) {
	c := protocompile.Compiler{Resolver: protocompile.WithStandardImports(&protocompile.SourceResolver{})}
	files, err := c.Compile(t.Context(), "platform/runtime/v1/runtime.proto")
	if err != nil {
		t.Fatal(err)
	}
	service := files[0].Services().ByName("RuntimeWorker")
	execute := service.Methods().ByName("Execute")
	read := func(name string, desc protoreflect.MessageDescriptor) *dynamicpb.Message {
		b, err := os.ReadFile("testdata/" + name + ".textproto")
		if err != nil {
			t.Fatal(err)
		}
		m := dynamicpb.NewMessage(desc)
		if err := prototext.Unmarshal(b, m); err != nil {
			t.Fatal(err)
		}
		return m
	}
	request := read("execute", execute.Input())
	result := read("result", execute.Output())
	field := func(m protoreflect.Message, name protoreflect.Name) protoreflect.Value {
		f := m.Descriptor().Fields().ByName(name)
		if f == nil || !m.Has(f) {
			t.Fatalf("missing %s.%s", m.Descriptor().Name(), name)
		}
		return m.Get(f)
	}
	if !proto.Equal(field(request, "execution").Message().Interface(), field(result, "execution").Message().Interface()) {
		t.Fatal("execution identity changed")
	}
	for name, m := range map[protoreflect.Name]*dynamicpb.Message{"input": request, "config": request, "output": result} {
		if !json.Valid(field(field(m, name).Message(), "json").Bytes()) {
			t.Errorf("invalid JSON in %s", name)
		}
	}
}
