import firebaseBase from '../playwright.firebase-base.ts';

export default firebaseBase([
  {
    name: 'boobtree',
    script: 'dev-boobtree',
    port: 4173,
    testIgnore: '**/passthepic.spec.ts'
  },
  {
    name: 'passthepic',
    script: 'dev-passthepic',
    port: 4174,
    testMatch: '**/passthepic.spec.ts'
  }
]);
