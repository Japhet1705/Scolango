import { describe, expect, it } from 'vitest';
import {
  can,
  isRole,
  PERMISSIONS,
  permissionsDe,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  ROLES,
} from './rbac';

describe('rôles et permissions', () => {
  it('déclare un libellé et une liste de permissions pour chaque rôle', () => {
    for (const role of ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
      expect(Array.isArray(ROLE_PERMISSIONS[role])).toBe(true);
    }
  });

  it('ne référence que des permissions connues', () => {
    const connues = new Set<string>(PERMISSIONS);
    for (const role of ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        expect(connues.has(permission)).toBe(true);
      }
    }
  });

  it('donne toutes les permissions au superadmin, toutes sauf « ecoles.gerer » à l’admin', () => {
    expect(permissionsDe('superadmin')).toHaveLength(PERMISSIONS.length);
    expect(permissionsDe('admin')).toHaveLength(PERMISSIONS.length - 1);
    expect(permissionsDe('admin')).not.toContain('ecoles.gerer');
    expect(can('superadmin', 'ecoles.gerer')).toBe(true);
    expect(can('admin', 'ecoles.gerer')).toBe(false);
  });

  it('reconnaît les rôles valides et rejette le reste', () => {
    expect(isRole('enseignant')).toBe(true);
    expect(isRole('admin')).toBe(true);
    expect(isRole('inconnu')).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(isRole(42)).toBe(false);
  });
});

describe('can', () => {
  it('autorise le personnel selon son rôle', () => {
    expect(can('enseignant', 'notes.saisir')).toBe(true);
    expect(can('enseignant', 'finance.encaisser')).toBe(false);
    expect(can('comptable', 'finance.encaisser')).toBe(true);
    expect(can('comptable', 'notes.saisir')).toBe(false);
    expect(can('secretaire', 'eleves.ecrire')).toBe(true);
    expect(can('secretaire', 'notes.saisir')).toBe(false);
    expect(can('surveillant', 'presences.saisir')).toBe(true);
    expect(can('directeur', 'audit.lire')).toBe(true);
  });

  it('limite les espaces parent et élève', () => {
    for (const permission of ['eleves.lire', 'eleves.ecrire', 'finance.encaisser', 'utilisateurs.gerer'] as const) {
      expect(can('parent', permission)).toBe(false);
      expect(can('eleve', permission)).toBe(false);
    }
    expect(can('parent', 'notes.lire')).toBe(true);
    expect(can('eleve', 'emploi_du_temps.lire')).toBe(true);
  });

  it('n’accorde aucune permission d’écriture opérationnelle à un rôle inconnu', () => {
    expect(can('parent', 'notes.saisir')).toBe(false);
    expect(can('eleve', 'notes.saisir')).toBe(false);
  });
});
