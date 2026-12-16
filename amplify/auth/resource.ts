import { defineAuth } from '@aws-amplify/backend';

/**
 * SmartRail Clean Authentication (Amazon Cognito)
 * Supports email/password sign-in, user role groups (PASSENGER, STAFF, ADMIN),
 * and custom attributes for railway division/zone assignment.
 */
export const auth = defineAuth({
  loginWith: {
    email: {
      verificationEmailStyle: 'CODE',
      verificationEmailSubject: 'Verify your SmartRail Clean account',
      verificationEmailBody: (createCode) =>
        `Your SmartRail Clean verification code is ${createCode()}. Do not share this code.`,
    },
  },
  groups: ['PASSENGER', 'STAFF', 'ADMIN'],
  userAttributes: {
    fullname: {
      required: true,
      mutable: true,
    },
    'custom:assignedZone': {
      dataType: 'String',
      mutable: true,
    },
  },
});
