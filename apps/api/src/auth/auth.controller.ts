import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { env } from '../config/env';
import { AuthService } from './auth.service';
import { CurrentPrincipal, Public, TeamOnly } from './decorators';
import { MIN_PASSWORD } from './password';
import type { Principal } from './principal';
import { REFRESH_TTL_DAYS, TokensService } from './tokens.service';

export const REFRESH_COOKIE = 'ja_rt';

const staffLogin = z.object({ email: z.string().email().max(191), password: z.string().min(1).max(200) });
const teamLogin = z.object({ login: z.string().trim().min(3).max(191), password: z.string().min(1).max(200) });
const setPassword = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(MIN_PASSWORD, `Password must be at least ${MIN_PASSWORD} characters`).max(200),
});
const forgot = z.object({ email: z.string().email().max(191) });

/** The refresh token lives only in an httpOnly cookie scoped to the /auth routes (JavaScript can't read it). */
function setRefreshCookie(res: Response, raw: string) {
  res.cookie(REFRESH_COOKIE, raw, {
    httpOnly: true,
    secure: env().NODE_ENV === 'production',
    sameSite: 'strict',
    path: env().COOKIE_PATH,
    maxAge: REFRESH_TTL_DAYS * 86_400_000,
  });
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('staff/login')
  @HttpCode(200)
  async staffLogin(@Body(new ZodPipe(staffLogin)) b: z.infer<typeof staffLogin>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.staffLogin(b.email, b.password, req.ip, req.get('user-agent'));
    if ('setPassword' in r) return r;
    setRefreshCookie(res, r.refresh.raw);
    return { accessToken: r.access, who: r.who };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('team/login')
  @HttpCode(200)
  async teamLogin(@Body(new ZodPipe(teamLogin)) b: z.infer<typeof teamLogin>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.teamLogin(b.login, b.password, req.ip, req.get('user-agent'));
    setRefreshCookie(res, r.refresh.raw);
    return { accessToken: r.access, who: r.who };
  }

  @TeamOnly()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('team/switch')
  @HttpCode(200)
  async switchTeam(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(z.object({ teamId: z.string().min(1).max(40) }))) b: { teamId: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.switchTeam(p, b.teamId, req.cookies?.[REFRESH_COOKIE], req.get('user-agent'));
    setRefreshCookie(res, r.refresh.raw);
    return { accessToken: r.access, who: r.who };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) throw new UnauthorizedException('Please log in');
    const r = await this.tokens.rotate(raw, req.get('user-agent'));
    setRefreshCookie(res, r.refresh.raw);
    return { accessToken: r.access };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (raw) await this.tokens.revoke(raw);
    res.clearCookie(REFRESH_COOKIE, { path: env().COOKIE_PATH });
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('set-password')
  @HttpCode(200)
  setPassword(@Body(new ZodPipe(setPassword)) b: z.infer<typeof setPassword>) {
    return this.auth.setPassword(b.token, b.password);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('team/forgot-password')
  @HttpCode(200)
  forgot(@Body(new ZodPipe(forgot)) b: z.infer<typeof forgot>) {
    return this.auth.teamForgotPassword(b.email);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('staff/forgot-password')
  @HttpCode(200)
  staffForgot(@Body(new ZodPipe(forgot)) b: z.infer<typeof forgot>, @Req() req: Request) {
    return this.auth.staffForgotPassword(b.email, req.ip);
  }

  @Get('me')
  me(@CurrentPrincipal() p: Principal) {
    return this.auth.me(p);
  }
}
