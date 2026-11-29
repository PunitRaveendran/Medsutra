// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MobileHome } from './MobileHome';

afterEach(() => {
  cleanup();
});

describe('MobileHome Screen', () => {
  it('renders branding, language chips, record button, transcript box, and mode buttons', () => {
    const handleNurse = vi.fn();
    const handleEngineer = vi.fn();

    render(
      <MobileHome
        onSelectNurse={handleNurse}
        onSelectEngineer={handleEngineer}
      />
    );

    expect(screen.getByText('MedSutra')).toBeDefined();
    expect(screen.getByTestId('chip-hindi')).toBeDefined();
    expect(screen.getByTestId('chip-hinglish')).toBeDefined();
    expect(screen.getByTestId('chip-tamil')).toBeDefined();
    expect(screen.getByTestId('chip-tanglish')).toBeDefined();
    expect(screen.getByTestId('record-button')).toBeDefined();
    expect(screen.getByTestId('transcript-box')).toBeDefined();
    expect(screen.getByTestId('nurse-button')).toBeDefined();
    expect(screen.getByTestId('engineer-button')).toBeDefined();
  });

  it('disables Nurse and Engineer buttons when transcript is empty', () => {
    const handleNurse = vi.fn();
    const handleEngineer = vi.fn();

    render(
      <MobileHome
        onSelectNurse={handleNurse}
        onSelectEngineer={handleEngineer}
      />
    );

    const nurseBtn = screen.getByTestId('nurse-button') as HTMLButtonElement;
    const engineerBtn = screen.getByTestId('engineer-button') as HTMLButtonElement;

    expect(nurseBtn.disabled).toBe(true);
    expect(engineerBtn.disabled).toBe(true);

    fireEvent.click(nurseBtn);
    expect(handleNurse).not.toHaveBeenCalled();

    fireEvent.click(engineerBtn);
    expect(handleEngineer).not.toHaveBeenCalled();
  });

  it('enables Nurse and Engineer buttons after transcript text is entered and routes correctly', () => {
    const handleNurse = vi.fn();
    const handleEngineer = vi.fn();

    render(
      <MobileHome
        onSelectNurse={handleNurse}
        onSelectEngineer={handleEngineer}
      />
    );

    const transcriptInput = screen.getByTestId('transcript-box');
    fireEvent.change(transcriptInput, {
      target: { value: 'Ward 2 oxygen concentrator red light is blinking' },
    });

    const nurseBtn = screen.getByTestId('nurse-button') as HTMLButtonElement;
    const engineerBtn = screen.getByTestId('engineer-button') as HTMLButtonElement;

    expect(nurseBtn.disabled).toBe(false);
    expect(engineerBtn.disabled).toBe(false);

    fireEvent.click(nurseBtn);
    expect(handleNurse).toHaveBeenCalledTimes(1);
    expect(handleNurse).toHaveBeenCalledWith(
      'Ward 2 oxygen concentrator red light is blinking',
      'hinglish'
    );
  });

  it('switches language chip state when a chip is clicked', () => {
    render(
      <MobileHome
        onSelectNurse={vi.fn()}
        onSelectEngineer={vi.fn()}
      />
    );

    const tamilChip = screen.getByTestId('chip-tamil');
    fireEvent.click(tamilChip);

    expect(tamilChip.className).toContain('bg-medsutra-600');
    expect(screen.getByText('(Tamil)')).toBeDefined();
  });
});
