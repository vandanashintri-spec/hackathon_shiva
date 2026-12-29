import { supabase } from './supabaseClient';
import type { CheckpostRecord } from './operationalData';

type RoleSummary = {
  code: 'field_officer' | 'supervisor' | 'admin';
  name: string;
};

type AccountSummary = {
  profile: {
    id: string;
    displayName: string;
  };
  roles: RoleSummary[];
};

export interface CreatedVehicleInspection {
  inspection_id: string;
  vehicle_id: string;
  reference_number: string;
  status: string;
}

export interface VehicleInspectionInput {
  checkpostId: string;
  registrationNumber: string;
  vehicleCategory: string;
  make: string | null;
  model: string | null;
  modelYear: number | null;
  color: string | null;
}

export class ProfileSetupError extends Error {
  constructor(
    readonly code: 'missing-profile' | 'inactive-profile' | 'missing-role' | 'database',
    message: string,
  ) {
    super(message);
    this.name = 'ProfileSetupError';
  }
}

export async function loadProfileAndRoles(userId: string): Promise<AccountSummary> {
  if (!supabase) {
    throw new ProfileSetupError('database', 'Local Supabase credentials are missing.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, display_name, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) {
    throw new ProfileSetupError('database', `Could not load the profile: ${profileError.message}`);
  }
  if (!profile) {
    throw new ProfileSetupError(
      'missing-profile',
      'This authenticated account has no CheckPost profile. Ask a local administrator to create the matching profile row.',
    );
  }
  if (!profile.is_active) {
    throw new ProfileSetupError(
      'inactive-profile',
      'This CheckPost profile is inactive. Ask a local administrator to review it.',
    );
  }

  const { data: assignments, error: assignmentsError } = await supabase
    .from('profile_roles')
    .select('role_id, valid_from, valid_until')
    .eq('profile_id', userId);

  if (assignmentsError) {
    throw new ProfileSetupError('database', `Could not load assigned roles: ${assignmentsError.message}`);
  }

  const now = Date.now();
  const activeRoleIds = [...new Set((assignments ?? [])
    .filter((assignment) => {
      const startsAt = Date.parse(assignment.valid_from);
      const endsAt = assignment.valid_until ? Date.parse(assignment.valid_until) : null;
      return startsAt <= now && (endsAt === null || endsAt > now);
    })
    .map((assignment) => assignment.role_id))];

  if (activeRoleIds.length === 0) {
    throw new ProfileSetupError(
      'missing-role',
      'No active role is assigned to this profile. Ask a local administrator to assign one.',
    );
  }

  const { data: roles, error: rolesError } = await supabase
    .from('roles')
    .select('id, code, name, is_active')
    .in('id', activeRoleIds)
    .eq('is_active', true)
    .order('name');

  if (rolesError) {
    throw new ProfileSetupError('database', `Could not load role details: ${rolesError.message}`);
  }
  if (!roles?.length) {
    throw new ProfileSetupError(
      'missing-role',
      'This profile has no active role. Ask a local administrator to review its role assignment.',
    );
  }

  return {
    profile: {
      id: profile.id,
      displayName: profile.display_name,
    },
    roles: roles.map(({ code, name }) => ({ code, name })),
  };
}

export async function loadCheckposts(): Promise<CheckpostRecord[]> {
  if (!supabase) {
    throw new Error('Local Supabase credentials are missing.');
  }

  const { data: checkposts, error: checkpostsError } = await supabase
    .from('checkposts')
    .select('id, code, name, police_station_id, is_active')
    .order('name');

  if (checkpostsError) {
    throw new Error(`Local database error loading checkposts: ${checkpostsError.message}`);
  }
  if (!checkposts?.length) {
    return [];
  }

  const stationIds = [...new Set(checkposts.map((checkpost) => checkpost.police_station_id))];
  const { data: stations, error: stationsError } = await supabase
    .from('police_stations')
    .select('id, name, district')
    .in('id', stationIds);

  if (stationsError) {
    throw new Error(`Local database error loading police stations: ${stationsError.message}`);
  }

  const stationById = new Map((stations ?? []).map((station) => [station.id, station]));
  return checkposts.map((checkpost) => {
    const station = stationById.get(checkpost.police_station_id);
    return {
      id: checkpost.id,
      code: checkpost.code,
      name: checkpost.name,
      station: station?.name ?? 'Unavailable to this account',
      district: station?.district ?? 'Unavailable',
      status: checkpost.is_active ? 'Active' : 'Inactive',
      officer: 'Not loaded',
    };
  });
}

export async function loadActiveCheckposts(): Promise<CheckpostRecord[]> {
  const checkposts = await loadCheckposts();
  return checkposts.filter((checkpost) => checkpost.status === 'Active');
}

export async function createVehicleInspection(
  input: VehicleInspectionInput,
): Promise<CreatedVehicleInspection> {
  if (!supabase) {
    throw new Error('Local Supabase credentials are missing.');
  }

  const { data, error } = await supabase.rpc('create_vehicle_inspection', {
    p_checkpost_id: input.checkpostId,
    p_registration_number: input.registrationNumber,
    p_vehicle_category: input.vehicleCategory,
    p_make: input.make,
    p_model: input.model,
    p_model_year: input.modelYear,
    p_color: input.color,
  });

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        'A vehicle with this registration already exists but is not available to this account. Ask an administrator to review access to the existing vehicle.',
      );
    }
    if (error.code === '42501') {
      throw new Error(
        `${error.message} Confirm that your active profile has the Field Officer role and an active assignment to this checkpost.`,
      );
    }
    throw new Error(`Could not save the inspection to local Supabase: ${error.message}`);
  }

  const created = data?.[0];
  if (!created) {
    throw new Error('Supabase returned no saved inspection record.');
  }
  return created;
}
