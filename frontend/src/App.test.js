import { render, screen } from "@testing-library/react";
import App from "./App";
test("shows Genie and safe empty checkout", () => {
  global.fetch = jest.fn(() => new Promise(() => {}));
  render(<App />);
  expect(screen.getByText(/Your cart is empty/)).toBeInTheDocument();
  expect(screen.getByText(/Review order/)).toBeDisabled();
});
