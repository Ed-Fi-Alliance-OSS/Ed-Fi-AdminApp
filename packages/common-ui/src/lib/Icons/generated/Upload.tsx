// This file was generated using "npm run generate:icons". Do not edit directly.

import { Icon } from '@chakra-ui/icon';
import { BiUpload } from 'react-icons/bi';
import type { IconProps } from '../types';

export function Upload({ isFilled, ...rest }: IconProps) {
  return <Icon as={isFilled ? undefined : BiUpload} {...rest} />;
}
Upload.displayName = 'Upload';
Upload.purpose = 'Upload a file';
