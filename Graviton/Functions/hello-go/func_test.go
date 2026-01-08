package main

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestMyHandler(t *testing.T) {
	testCases := []struct {
		name     string
		input    string
		expected string
	}{
		{"WithName", `{"name":"Claude"}`, "Hello Claude"},
		{"WithOracleName", `{"name":"Oracle Functions"}`, "Hello Oracle Functions"},
		{"EmptyJSON", `{}`, "Hello World"},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			in := strings.NewReader(tc.input)
			var out bytes.Buffer

			// Call the actual handler from func.go
			myHandler(context.Background(), in, &out)

			var response struct {
				Msg string `json:"message"`
			}
			if err := json.Unmarshal(out.Bytes(), &response); err != nil {
				t.Fatalf("Failed to decode response: %v, output was: %s", err, out.String())
			}

			if response.Msg != tc.expected {
				t.Errorf("Expected message %q, got %q", tc.expected, response.Msg)
			}
		})
	}
}
