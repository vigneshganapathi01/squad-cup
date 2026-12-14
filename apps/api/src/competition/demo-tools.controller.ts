import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { DemoToolsService, demoToolsOn } from './demo-tools.service';

const sampleSchema = z.object({ count: z.number().int().min(1).max(600) });

/** Settings → Demo data. Every route answers 404 unless DEMO_TOOLS=true. */
@Controller()
export class DemoToolsController {
  constructor(private readonly demo: DemoToolsService) {}

  @RequirePermissions('tournament.manage')
  @Get('admin/demo-tools')
  status() {
    return { on: demoToolsOn() };
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments/:id/demo/sample-teams')
  sample(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(sampleSchema)) b: z.infer<typeof sampleSchema>) {
    return this.demo.sampleTeams(p, id, b.count);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/stages/:id/demo/simulate')
  simulate(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.demo.simulateStage(p, id);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments/:id/demo/reset')
  reset(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.demo.reset(p, id);
  }
}
