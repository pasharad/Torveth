package runtime

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
)

// Keep framework messages inside the adapter. Only validated JSON crosses gRPC.
type triageModel func(context.Context, []byte) ([]byte, error)

func newEinoModel(ctx context.Context) (triageModel, error) {
	chain, err := compose.NewChain[[]*schema.Message, *schema.Message]().AppendChatModel(offlineChat{}).Compile(ctx)
	if err != nil {
		return nil, err
	}
	return func(ctx context.Context, input []byte) ([]byte, error) {
		reply, err := chain.Invoke(ctx, []*schema.Message{schema.UserMessage(string(input))})
		if err != nil {
			return nil, err
		}
		return json.Marshal(map[string]string{"summary": reply.Content})
	}, nil
}

// offlineChat implements Eino's BaseChatModel without provider I/O.
type offlineChat struct{}

func (offlineChat) Generate(ctx context.Context, messages []*schema.Message, _ ...model.Option) (*schema.Message, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	var check struct{ Expected, Actual int }
	if len(messages) != 1 || json.Unmarshal([]byte(messages[0].Content), &check) != nil {
		return nil, errors.New("invalid HTTP check")
	}
	return schema.AssistantMessage(fmt.Sprintf("Expected HTTP %d, received %d.", check.Expected, check.Actual), nil), nil
}

func (m offlineChat) Stream(ctx context.Context, messages []*schema.Message, opts ...model.Option) (*schema.StreamReader[*schema.Message], error) {
	reply, err := m.Generate(ctx, messages, opts...)
	if err != nil {
		return nil, err
	}
	return schema.StreamReaderFromArray([]*schema.Message{reply}), nil
}
