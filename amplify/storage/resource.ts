import { defineStorage } from '@aws-amplify/backend';

/**
 * SmartRail Clean Evidence Storage (Amazon S3)
 * Stores passenger-uploaded photographs under least-privilege path prefixes.
 */
export const storage = defineStorage({
  name: 'smartrailComplaintPhotos',
  access: (allow) => ({
    'complaints/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.groups(['STAFF', 'ADMIN']).to(['read']),
    ],
    'public-reference/*': [
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
    ],
  }),
});
