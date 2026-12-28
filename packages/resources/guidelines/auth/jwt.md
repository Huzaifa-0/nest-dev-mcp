---
package: '@nestjs/jwt'
versionRange: '>=10.0.0 <13.0.0'
order: 40
---

## Authentication (JWT)

- Authenticate by default: register the auth guard with `APP_GUARD` and opt routes out with a `@Public()` decorator.
- Read tokens with `verifyAsync()`. `decode()` does not check the signature, so never trust its result.
- Load the secret from configuration, and give access tokens a short `expiresIn`. A number means seconds.
- Keep secrets, and data that can change such as roles, out of the payload. It is readable by anyone.
