import { Test, TestingModule } from '@nestjs/testing';
import { CategoryConfigModule } from './category-config.module';
import { CategoryConfigService } from './category-config.service';
import { CategoryConfigController } from './category-config.controller';
import { PrismaService } from '../prisma/prisma.service';
import { HttpModule } from '@nestjs/axios';
import { PrismaModule } from '../prisma/prisma.module';
import { Global, Module } from '@nestjs/common';
import { authGuardDependencyMocks } from '../common/mock-objects';
import { DeviceTokenService } from '../auth/device-token.service';
import { NonceService } from '../auth/nonce.service';
import { HmacSignatureService } from '../auth/hmac-signature.service';

// In the app these come from the global AuthModule; the controller's
// AuthGuard needs them here.
@Global()
@Module({
  providers: authGuardDependencyMocks,
  exports: [DeviceTokenService, NonceService, HmacSignatureService],
})
class AuthGuardDependenciesModule {}

describe('CategoryConfigModule', () => {
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule, AuthGuardDependenciesModule, CategoryConfigModule],
    })
    .overrideProvider(PrismaService).useValue({})
    .compile();
  });

  it('should be defined', () => {
    expect(module).toBeDefined();
  });

  it('should provide CategoryConfigService', () => {
    const service = module.get<CategoryConfigService>(CategoryConfigService);
    expect(service).toBeDefined();
  });

  it('should provide CategoryConfigController', () => {
    const controller = module.get<CategoryConfigController>(CategoryConfigController);
    expect(controller).toBeDefined();
  });

  it('should provide HttpModule', () => {
    const http = module.get<HttpModule>(HttpModule);
    expect(http).toBeDefined();
  });
});
