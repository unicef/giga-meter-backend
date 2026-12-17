import { GUARDS_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../common/public.decorator';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminWhitelistController } from './admin-whitelist.controller';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

describe('AdminWhitelistController', () => {
  it('needs a portal sign-in but no extra permission', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, AdminWhitelistController),
    ).toEqual([AdminAuthGuard]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminWhitelistController)).toBe(
      true,
    );
    const handler = AdminWhitelistController.prototype.overview;
    expect(
      Reflect.getMetadata('adminPortalPermissions', handler),
    ).toBeUndefined();
  });

  it('returns the overview from the service', async () => {
    const overview = {
      production: { countries: [] },
      staging: { available: false },
    };
    const controller = new AdminWhitelistController({
      overview: jest.fn().mockResolvedValue(overview),
    } as any);
    await expect(controller.overview()).resolves.toBe(overview);
  });

  it('needs can_whitelist_country to whitelist, and passes who did it', async () => {
    const handler = AdminWhitelistController.prototype.add;
    expect(Reflect.getMetadata('adminPortalPermissions', handler)).toEqual([
      'can_whitelist_country',
    ]);
    const whitelist = jest.fn().mockResolvedValue({ added: true });
    const controller = new AdminWhitelistController({ whitelist } as any);
    await controller.add('FJ', { email: 'boss@example.org' } as any);
    expect(whitelist).toHaveBeenCalledWith('FJ', 'boss@example.org');
  });

  it('offers only reading and adding, never removing', () => {
    const methods = Object.getOwnPropertyNames(
      AdminWhitelistController.prototype,
    )
      .filter((name) => name !== 'constructor')
      .map((name) =>
        Reflect.getMetadata(
          METHOD_METADATA,
          (AdminWhitelistController.prototype as any)[name],
        ),
      );
    expect(methods.sort()).toEqual(
      [RequestMethod.GET, RequestMethod.POST].sort(),
    );
  });
});
