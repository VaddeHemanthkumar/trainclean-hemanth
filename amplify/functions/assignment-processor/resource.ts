import { defineFunction } from '@aws-amplify/backend';

export const assignmentProcessor = defineFunction({
  name: 'assignment-processor',
  entry: './handler.ts',
});
