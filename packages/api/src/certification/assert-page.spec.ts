import { BadRequestException } from '@nestjs/common';
import { assertPage } from './assert-page';

describe('assertPage', () => {
  it('accepts the first page and the largest limit', () => {
    expect(() => assertPage(0, 200, 200)).not.toThrow();
  });

  it('accepts the largest safe offset', () => {
    expect(() => assertPage(Number.MAX_SAFE_INTEGER, 1, 200)).not.toThrow();
  });

  it('rejects a negative offset', () => {
    expect(() => assertPage(-1, 50, 200)).toThrow(
      new BadRequestException('offset must be 0 or more.'),
    );
  });

  it('rejects an offset past the safe integers, which the database cannot page to', () => {
    expect(() => assertPage(1e20, 50, 200)).toThrow(
      new BadRequestException('offset is too large.'),
    );
  });

  it.each([0, 201])('rejects a limit of %i', (limit) => {
    expect(() => assertPage(0, limit, 200)).toThrow(
      new BadRequestException('limit must be between 1 and 200.'),
    );
  });
});
