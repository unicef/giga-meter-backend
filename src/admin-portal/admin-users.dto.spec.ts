import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  ExchangeSignInCodeDto,
  ListAdminUsersQueryDto,
  UpdateAdminUserDto,
} from './admin-users.dto';

const errorsFor = (cls: any, body: object) =>
  validateSync(plainToInstance(cls, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map((e) => e.property);

describe('UpdateAdminUserDto', () => {
  it('accepts either field, or both', () => {
    expect(errorsFor(UpdateAdminUserDto, { is_active: false })).toEqual([]);
    expect(errorsFor(UpdateAdminUserDto, { role: 'Admin' })).toEqual([]);
    expect(
      errorsFor(UpdateAdminUserDto, { is_active: true, role: 'Read Only' }),
    ).toEqual([]);
  });

  it('refuses null instead of treating it as "no change"', () => {
    expect(errorsFor(UpdateAdminUserDto, { is_active: null })).toEqual([
      'is_active',
    ]);
    expect(errorsFor(UpdateAdminUserDto, { role: null })).toEqual(['role']);
  });

  it('refuses unknown roles and extra fields', () => {
    expect(errorsFor(UpdateAdminUserDto, { role: 'Owner' })).toEqual(['role']);
    expect(errorsFor(UpdateAdminUserDto, { email: 'x@y.z' })).toEqual([
      'email',
    ]);
  });
});

describe('ListAdminUsersQueryDto', () => {
  it('accepts the three access groups, or none', () => {
    for (const access of ['admin', 'viewer', 'off', undefined]) {
      expect(errorsFor(ListAdminUsersQueryDto, { access })).toEqual([]);
    }
  });

  it('refuses any other access group', () => {
    expect(errorsFor(ListAdminUsersQueryDto, { access: 'Admin' })).toEqual([
      'access',
    ]);
  });
});

describe('ExchangeSignInCodeDto', () => {
  const verifier = 'a'.repeat(43);
  it('accepts a code and verifier', () => {
    expect(
      errorsFor(ExchangeSignInCodeDto, { code: 'abc_-1', verifier }),
    ).toEqual([]);
  });
  it('refuses short verifiers and odd characters', () => {
    expect(
      errorsFor(ExchangeSignInCodeDto, { code: 'abc', verifier: 'short' }),
    ).toEqual(['verifier']);
    expect(errorsFor(ExchangeSignInCodeDto, { code: 'a b', verifier })).toEqual(
      ['code'],
    );
  });
});
