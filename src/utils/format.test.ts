import { formatAmount, formatCurrency, formatDate, formatMonthYear, formatShortDate, roomLabel } from './format';

describe('roomLabel', () => {
  it('uses the room name when there is one', () => {
    expect(roomLabel({ id: 10, name: 'Flat 302' })).toBe('Flat 302');
  });

  it('falls back to the room id for unnamed rooms', () => {
    expect(roomLabel({ id: 10, name: null })).toBe('Room #10');
    expect(roomLabel({ id: 10, name: undefined })).toBe('Room #10');
  });
});

describe('formatCurrency', () => {
  it('formats with rupee symbol and two decimals', () => {
    expect(formatCurrency(99)).toBe('₹99.00');
    expect(formatCurrency(99.5)).toBe('₹99.50');
    expect(formatCurrency(0)).toBe('₹0.00');
  });
});

describe('formatAmount', () => {
  it('formats absolute value as INR with no decimals', () => {
    expect(formatAmount(-1500)).toBe(formatAmount(1500));
    expect(formatAmount(0)).toContain('0');
  });
});

describe('formatDate', () => {
  it('renders a locale date string', () => {
    expect(formatDate('2026-07-01T00:00:00Z')).toEqual(
      new Date('2026-07-01T00:00:00Z').toLocaleDateString('en-IN'),
    );
  });
});

describe('formatShortDate', () => {
  it('renders day and short month', () => {
    expect(formatShortDate('2026-07-01T00:00:00Z')).toEqual(
      new Date('2026-07-01T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    );
  });
});

describe('formatMonthYear', () => {
  it('renders month and year', () => {
    expect(formatMonthYear('2026-07-01T00:00:00Z')).toEqual(
      new Date('2026-07-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    );
  });
});
