import { completeRows } from './complete-rows';

describe('completeRows', () => {
  it('leaves full, long and blank lines as they are', () => {
    const text = '\r\na,b\r\n1,2\r\n\r\n1,2,3\r\n';

    expect(completeRows(text, 0)).toBe(text);
  });

  it('is null when it would add more commas than the limit', () => {
    const text = 'a,b,c\r\n1\r\n2,3\r\n';

    expect(completeRows(text, 3)).toBe('a,b,c\r\n1,,\r\n2,3,\r\n');
    expect(completeRows(text, 2)).toBeNull();
  });
});
