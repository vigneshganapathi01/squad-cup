import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import { adminChange, adminInput, type AdminChange, type AdminInput } from './staff-rules';
import { StaffService } from './staff.service';

/** Admin → Admins. Only the super admin has staff.manage. */
@RequirePermissions('staff.manage')
@Controller('admin/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  list(@CurrentPrincipal() p: Principal) {
    return this.staff.list(p);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  add(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(adminInput)) b: AdminInput) {
    return this.staff.add(p, b);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch(':id')
  change(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(adminChange)) b: AdminChange) {
    return this.staff.change(p, id, b);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/send-login')
  @HttpCode(200)
  sendLogin(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.staff.sendLogin(p, id);
  }
}
