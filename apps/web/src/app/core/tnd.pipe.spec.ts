import { TndPipe } from './tnd.pipe';

describe('TndPipe', () => {
  const pipe = new TndPipe();

  it('converts millimes to dinars with 3 decimals', () => {
    expect(pipe.transform(6_779_900)).toBe('6,779.900 TND');
    expect(pipe.transform(-250_000)).toBe('-250.000 TND');
  });

  it('masks amounts and shows unknown values as a dash', () => {
    expect(pipe.transform(6_779_900, true)).toBe('•••');
    expect(pipe.transform(null)).toBe('—');
  });
});
