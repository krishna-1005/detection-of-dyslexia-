import { render, screen } from '@testing-library/react';

test('renders Cognilex platform home experience', async () => {
  const App = require('./App').default;
  render(<App />);
  const brandMatches = await screen.findAllByText(/Cognilex/i);
  expect(brandMatches.length).toBeGreaterThan(0);
});
