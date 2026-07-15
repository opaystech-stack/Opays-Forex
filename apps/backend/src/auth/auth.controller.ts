import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import * as crypto from 'node:crypto';
import { CurrentUser, Public } from '../common/auth/decorators';
import { AuthUser } from '../common/auth/roles.enum';
import { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import { LoginDto, RefreshDto, RegisterDto } from './dto/auth.dto';
import { OnboardingDto } from './dto/onboarding.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly googleAuthService: GoogleAuthService,
  ) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.sub);
  }

  /** Enregistre les préférences sectorielles et le rôle principal (onboarding QCM). */
  @Post('onboarding')
  @HttpCode(200)
  async onboarding(@CurrentUser() user: AuthUser, @Body() dto: OnboardingDto) {
    return this.auth.saveOnboarding(user.sub, dto);
  }

  /** Lance le flux OAuth Google (redirection). */
  @Public()
  @Get('google')
  redirectToGoogle(@Res() res: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID ?? '';
    const redirectUri = process.env.GOOGLE_CALLBACK_URL ?? 'http://localhost:3000/auth/google/callback';
    const scope = encodeURIComponent('email profile');
    const state = Buffer.from(randomUUID()).toString('base64url');
    // Stocke state côté cookie temporaire pour mitigation CSRF.
    res.cookie('google_oauth_state', state, { httpOnly: true, maxAge: 600_000, sameSite: 'lax' });
    const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${scope}&state=${state}`;
    return res.redirect(url);
  }

  /** Callback Google OAuth : échange le code, crée/connecte l'utilisateur, redirige vers le frontend. */
  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.googleAuthService.callback(code, state, {
      storedState: req.cookies?.google_oauth_state ?? null,
      clearStateCookie: () => res.clearCookie('google_oauth_state'),
    });
    const frontendUrl = process.env.GOOGLE_CALLBACK_REDIRECT_URL ?? 'http://localhost:3001/google-callback';
    const params = new URLSearchParams({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: encodeURIComponent(JSON.stringify(result.user)),
    });
    return res.redirect(`${frontendUrl}?${params.toString()}`);
  }
}

function randomUUID(): string {
  return crypto.randomUUID();
}
