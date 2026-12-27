import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "./App";
test("shows Genie and safe empty checkout", () => {
  global.fetch = jest.fn(() => new Promise(() => {}));
  render(<App />);
  expect(screen.getByText(/Your cart is empty/)).toBeInTheDocument();
  expect(screen.getByText(/Log in to order/)).toBeDisabled();
  expect(screen.queryByText(/Yes, confirm/)).not.toBeInTheDocument();
});

test("mic reflects browser events, stops on demand and never submits dictated words", () => {
  global.fetch = jest.fn(() => new Promise(() => {}));
  let recognition;
  window.SpeechRecognition = class {
    constructor() {
      recognition = this;
    }
    start = jest.fn();
    stop = jest.fn();
    abort = jest.fn();
  };
  const { unmount } = render(<App />);
  const calls = global.fetch.mock.calls.length;
  fireEvent.click(screen.getByText("Mic off"));
  expect(screen.getByText("Starting…")).toBeVisible();
  act(() => recognition.onstart());
  expect(screen.getByRole("button", { name: "Mic on" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  act(() => recognition.onresult({ results: [[{ transcript: "one dosa" }]] }));
  expect(screen.getByLabelText("Message Genie")).toHaveValue("one dosa");
  fireEvent.click(screen.getByText("Mic on"));
  expect(recognition.stop).toHaveBeenCalledTimes(1);
  act(() => {
    recognition.onaudioend();
    recognition.onend();
  });
  expect(screen.getByText("Mic off")).toBeVisible();
  expect(global.fetch.mock.calls.length).toBe(calls);
  fireEvent.click(screen.getByText("Mic off"));
  act(() => recognition.onerror({ error: "not-allowed" }));
  expect(screen.getByText("Mic off")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Allow microphone access",
  );
  fireEvent.click(screen.getByText("Mic off"));
  unmount();
  expect(recognition.abort).toHaveBeenCalled();
  delete window.SpeechRecognition;
});

test("read aloud is independent of the microphone and cancels speech", () => {
  global.fetch = jest.fn(() => new Promise(() => {}));
  window.speechSynthesis = { cancel: jest.fn(), speak: jest.fn() };
  window.SpeechSynthesisUtterance = jest.fn();
  render(<App />);
  const speaker = screen.getByText("Read aloud");
  fireEvent.click(speaker);
  expect(speaker).toHaveAttribute("aria-pressed", "true");
  expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Mic off")).toBeVisible();
  fireEvent.click(speaker);
  expect(window.speechSynthesis.cancel).toHaveBeenCalled();
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
});
