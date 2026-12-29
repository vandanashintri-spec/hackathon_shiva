export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      roles: Table<{
        id: string;
        code: 'field_officer' | 'supervisor' | 'admin';
        name: string;
        is_active: boolean;
      }>;
      profile_roles: Table<{
        profile_id: string;
        role_id: string;
        valid_from: string;
        valid_until: string | null;
      }>;
      checkposts: Table<{
        id: string;
        police_station_id: string;
        code: string;
        name: string;
        location: Json;
        is_active: boolean;
      }>;
      police_stations: Table<{
        id: string;
        name: string;
        district: string;
      }>;
      inspections: Table<{
        id: string;
        reference_number: string;
        checkpost_id: string;
        vehicle_id: string;
        officer_id: string;
        status: 'draft' | 'submitted' | 'under_review' | 'completed' | 'referred';
        inspection_started_at: string | null;
        inspection_completed_at: string | null;
      }>;
      vehicles: Table<{
        id: string;
        registration_number: string;
        vehicle_category: string | null;
        make: string | null;
        model: string | null;
        model_year: number | null;
        color: string | null;
      }>;
      profiles: Table<{
        id: string;
        display_name: string;
        is_active: boolean;
      }>;
    };
    Views: Record<string, never>;
    Functions: {
      create_vehicle_inspection: {
        Args: {
          p_checkpost_id: string;
          p_registration_number: string;
          p_vehicle_category: string;
          p_make: string | null;
          p_model: string | null;
          p_model_year: number | null;
          p_color: string | null;
        };
        Returns: {
          inspection_id: string;
          vehicle_id: string;
          reference_number: string;
          status: string;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
