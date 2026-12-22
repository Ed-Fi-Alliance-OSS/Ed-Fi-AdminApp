import { BadRequestException } from '@nestjs/common';

export function assertPage(offset: number, limit: number, maxLimit: number) {
  if (offset < 0) throw new BadRequestException('offset must be 0 or more.');
  if (!Number.isSafeInteger(offset)) throw new BadRequestException('offset is too large.');
  if (limit < 1 || limit > maxLimit) {
    throw new BadRequestException(`limit must be between 1 and ${maxLimit}.`);
  }
}
