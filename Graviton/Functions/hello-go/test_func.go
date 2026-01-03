package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
)

type Person struct {
	Name string `json:"name"`
}

// Test the function locally without FDK
func testFunction() {
	testCases := []struct {
		name  string
		input string
	}{
		{"WithName", `{"name":"Claude"}`},
		{"WithOracleName", `{"name":"Oracle Functions"}`},
		{"EmptyJSON", `{}`},
		{"WorldDefault", `{"name":"World"}`},
	}

	for _, tc := range testCases {
		fmt.Printf("\n=== Test: %s ===\n", tc.name)
		fmt.Printf("Input: %s\n", tc.input)

		// Create input reader
		in := bytes.NewBufferString(tc.input)
		out := &bytes.Buffer{}

		// Decode input
		p := &Person{Name: "World"}
		json.NewDecoder(in).Decode(p)

		// Create response
		msg := struct {
			Msg string `json:"message"`
		}{
			Msg: fmt.Sprintf("Hello %s", p.Name),
		}

		log.Printf("Inside Go Hello World function with name: %s", p.Name)

		// Encode output
		json.NewEncoder(out).Encode(&msg)

		fmt.Printf("Output: %s\n", out.String())
	}
}

func main() {
	fmt.Println("Testing hello-go function locally...")
	testFunction()
}
