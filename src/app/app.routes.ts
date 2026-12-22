import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { LoginComponent } from './pages/login/login.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { DashboardHome } from './pages/dashboard/dashboard-home/dashboard-home';
import { ProfilePage } from './pages/dashboard/profile-page/profile-page';
import { GenerateCvPage } from './pages/dashboard/generate-cv-page/generate-cv-page';
import { CvPreviewPage } from './pages/dashboard/cv-preview/cv-preview-page';
import { McpSettingsPage } from './pages/dashboard/mcp-settings/mcp-settings-page';
import { CvHistoryPage } from './pages/dashboard/cv-history/cv-history-page';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: 'reset-password', component: ResetPasswordComponent, canActivate: [authGuard] },
  {
    path: 'dashboard',
    component: DashboardComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: DashboardHome },
      { path: 'profile', component: ProfilePage },
      { path: 'generate-cv', component: GenerateCvPage },
      { path: 'generate-cv/preview', component: CvPreviewPage },
      { path: 'history', component: CvHistoryPage },
      { path: 'settings', component: McpSettingsPage },
      { path: 'perfil', redirectTo: 'profile', pathMatch: 'full' },
      { path: 'generar-cv', redirectTo: 'generate-cv', pathMatch: 'full' },
      { path: 'generar-cv/vista-previa', redirectTo: 'generate-cv/preview', pathMatch: 'full' },
    ],
  },
  { path: 'e2e/cv-layout', component: CvPreviewPage },
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  { path: '**', redirectTo: '/login' },
];
