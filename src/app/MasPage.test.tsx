// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { renderWithApp } from '@/test-utils/render';
import { CREDITS } from './credits';
import MasPage from './MasPage';

describe('MasPage', () => {
  it('muestra los derechos de autor y el enlace al portafolio', async () => {
    await renderWithApp(<MasPage />);
    expect(
      await screen.findByText(/Lorenzo Ramirez Reyes\. Todos los derechos reservados/),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ver portafolio del desarrollador' });
    expect(link).toHaveAttribute('href', CREDITS.portfolioUrl);
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
