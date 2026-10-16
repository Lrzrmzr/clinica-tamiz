// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('renderiza el título', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Clínica Tamiz' })).toBeInTheDocument();
  });
});
