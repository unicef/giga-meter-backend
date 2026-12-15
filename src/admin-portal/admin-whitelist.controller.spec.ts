import { GUARDS_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../common/public.decorator';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminWhitelistController } from './admin-whitelist.controller';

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
});
