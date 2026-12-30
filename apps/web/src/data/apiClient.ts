import { clientEnv } from '../config/env';
import { supabase } from './supabaseClient';

export class APIRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'APIRequestError';
  }
}

export interface APIRecord {
  id: string;
  [key: string]: unknown;
}

export interface APICheckpost {
  id: string;
  code: string;
  name: string;
  station: string | null;
  district: string | null;
  status: 'Active' | 'Inactive';
}

export interface APIInspection extends APIRecord {
  reference_number: string;
  checkpost_id: string;
  vehicle_id: string;
  officer_id: string;
  status: 'draft' | 'submitted' | 'under_review' | 'completed' | 'referred';
  inspection_started_at: string | null;
  inspection_completed_at: string | null;
  vehicle: { registration_number: string } | null;
  checkpost: { code: string; name: string } | null;
  officer: { display_name: string } | null;
}

export interface APIIncident extends APIRecord {
  reference_number: string;
  status: string;
  incident_type: string;
  severity: string | null;
  summary: string;
  checkpost_id: string;
  inspection_id: string | null;
  occurred_at: string;
  created_at: string;
  checkpost?: { code: string; name: string } | null;
  inspection?: { reference_number: string } | null;
}

export interface APIEmergencyAlert extends APIRecord {
  reference_number: string;
  status: 'alert_received' | 'acknowledged' | 'assistance_dispatched' | 'resolved';
  officer_id: string;
  checkpost_id: string;
  inspection_id: string | null;
  assigned_station_id: string;
  latitude: number;
  longitude: number;
  location_source: 'device_gps' | 'assigned_checkpost';
  emergency_type: string;
  alert_message: string;
  created_at: string;
  acknowledged_at: string | null;
  dispatched_at: string | null;
  resolved_at: string | null;
  responded_by: string | null;
  officer?: { display_name: string; badge_reference: string | null } | null;
  checkpost?: { code: string; name: string } | null;
  station?: { code: string; name: string; district: string } | null;
}

export interface APIInspectionPersonCreate {
  person_type: 'driver' | 'passenger';
  display_name: string;
  phone_number: string | null;
  identity_document_type: string | null;
  identity_document_reference: string | null;
  seat_or_position: string | null;
  remarks: string | null;
}

export interface APIInspectionDocumentCreate {
  subject_type: 'vehicle' | 'driver' | 'passenger';
  person_index: number | null;
  document_type: string;
  document_reference: string | null;
  issuing_authority: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  check_status: 'present' | 'missing' | 'invalid' | 'expired' | 'unable_to_verify' | 'not_applicable';
  remarks: string | null;
}

export interface APIInspectionCashFindingCreate {
  currency_code: string;
  estimated_amount: number | null;
  cash_source_description: string | null;
  quantity_reference: string | null;
  notes: string | null;
}

export interface APIInspectionGoodsFindingCreate {
  category: string | null;
  description: string;
  quantity: number | null;
  unit: string | null;
  estimated_value: number | null;
  currency_code: string | null;
  origin_reference: string | null;
  destination_reference: string | null;
  custody_reference: string | null;
  seal_reference: string | null;
}

export interface APIInspectionCreate {
  checkpost_id: string;
  registration_number: string;
  vehicle_category: string;
  make: string | null;
  model: string | null;
  model_year: number | null;
  color: string | null;
  persons: APIInspectionPersonCreate[];
  documents: APIInspectionDocumentCreate[];
  cash_findings: APIInspectionCashFindingCreate[];
  goods_findings: APIInspectionGoodsFindingCreate[];
}

export interface APIIncidentCreate {
  checkpost_id: string;
  inspection_id: string | null;
  incident_type: string;
  severity: string | null;
  summary: string;
  occurred_at: string;
}

export interface APIEvidence {
  id: string;
  evidence_reference: string;
  storage_bucket: string;
  storage_object_path: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_hash: string;
  chain_status: 'captured';
  created_at: string;
}

export interface AIDocumentReview {
  review_required: true;
  label: 'AI suggestions — human review required';
  result: {
    document_type: string | null;
    summary: string;
    suggestions: { field: string; observation: string; confidence: number }[];
    questions_for_reviewer: string[];
  };
  disclaimer: string;
}

export interface APIHealth {
  status: string;
  configuration: {
    supabase: boolean;
    gemini_document_review: boolean;
    evidence_storage: boolean;
  };
}

export interface PollingStation {
  id: string; code: string; name: string; address: string; district: string; zone: string; sector: string;
  latitude?: number | null; longitude?: number | null;
}
export interface ReadinessChecklistItem { item_code: string; item_label: string; result: 'pass'|'fail'|'na'|null; remarks: string }
export interface ReadinessInspection {
  id: string; reference_number: string; client_record_id: string; polling_station_id: string; inspector_id: string;
  inspection_type: string; status: string; remarks: string; created_at: string; submitted_at: string|null;
  station?: PollingStation; officer?: {display_name:string;badge_reference:string|null}|null; items?: ReadinessChecklistItem[]; can_edit?:boolean;
}
export interface ReadinessDashboard {
  stations_total: number; stations_inspected: number; pending_inspections: number; failed_checks: number;
  overdue_followups: number; readiness_percent: number;
}
export interface ReadinessIssue {
  id: string; inspection_id: string; polling_station_id: string; description: string; severity: string;
  assigned_to: string|null; due_date: string|null; status: string; created_at: string;
  station?: {code:string;name:string};
}
export interface ReadinessAssignee { id:string; display_name:string; badge_reference:string|null }

export async function checkAPIHealth(): Promise<APIHealth> {
  if (!clientEnv.aiServiceUrl) {
    throw new APIRequestError(
      'FastAPI URL is not configured. Set VITE_AI_SERVICE_URL in the web local environment and restart Vite.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${clientEnv.aiServiceUrl.replace(/\/+$/, '')}/health`, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new APIRequestError(
      'FastAPI URL is configured, but /health could not be reached from this browser. Start FastAPI and verify its host, port, and CORS allowlist.',
    );
  }

  if (!response.ok) {
    throw new APIRequestError(
      `FastAPI URL is configured, but /health returned HTTP ${response.status}. Check the service logs and route.`,
      response.status,
    );
  }

  const body = await response.json().catch(() => null) as APIHealth | null;
  if (!body || body.status !== 'ok' || typeof body.configuration?.supabase !== 'boolean') {
    throw new APIRequestError('FastAPI /health returned an invalid response.');
  }
  return body;
}

export async function requestAPI<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!clientEnv.aiServiceUrl) {
    throw new APIRequestError(
      'FastAPI URL is not configured. Set VITE_AI_SERVICE_URL in the web local environment and restart Vite.',
    );
  }
  if (!supabase) {
    throw new APIRequestError('Supabase is not configured; sign-in is unavailable.');
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new APIRequestError(`Could not read the Supabase session: ${error.message}`);
  }
  const token = data.session?.access_token;
  if (!token) {
    throw new APIRequestError('Your Supabase session is missing or expired. Sign in again.', 401);
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(
      `${clientEnv.aiServiceUrl.replace(/\/+$/, '')}/api/v1${path}`,
      { ...init, headers },
    );
  } catch {
    throw new APIRequestError(
      'FastAPI is configured but could not be reached for this request. Confirm the service is running, then retry; the status banner checks /health.',
    );
  }

  const body = await response.json().catch(() => null) as { detail?: unknown } | null;
  if (!response.ok) {
    const detail = typeof body?.detail === 'string'
      ? body.detail
      : `The API request failed with status ${response.status}.`;
    throw new APIRequestError(detail, response.status);
  }
  if (body === null) {
    throw new APIRequestError('The FastAPI service returned an unreadable response.', response.status);
  }
  return body as T;
}

export const getCheckposts = () =>
  requestAPI<APICheckpost[]>('/checkposts');

export const listInspections = () =>
  requestAPI<APIInspection[]>('/inspections?limit=100');

export const getInspection = (inspectionId: string) =>
  requestAPI<APIInspection>(`/inspections/${encodeURIComponent(inspectionId)}`);

export const createInspection = (payload: APIInspectionCreate) =>
  requestAPI<{
    inspection_id: string;
    vehicle_id: string;
    reference_number: string;
    status: 'draft';
  }>('/inspections', { method: 'POST', body: JSON.stringify(payload) });

export const listIncidents = () =>
  requestAPI<APIIncident[]>('/incidents?limit=100');

export const listEmergencyAlerts = () =>
  requestAPI<APIEmergencyAlert[]>('/emergency-alerts?limit=100');

export const updateEmergencyAlertStatus = (alertId: string, status: APIEmergencyAlert['status']) =>
  requestAPI<Pick<APIEmergencyAlert, 'id'|'reference_number'|'status'|'acknowledged_at'|'dispatched_at'|'resolved_at'>>(
    `/emergency-alerts/${encodeURIComponent(alertId)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
  );

export const reportIncident = (payload: APIIncidentCreate) =>
  requestAPI<APIIncident>('/incidents', { method: 'POST', body: JSON.stringify(payload) });

export const uploadEvidence = (file: File, inspectionId: string, coords?: {latitude:number;longitude:number}) => {
  const form = new FormData();
  form.append('file', file);
  form.append('inspection_id', inspectionId);
  if(coords){form.append('latitude',String(coords.latitude));form.append('longitude',String(coords.longitude));}
  return requestAPI<APIEvidence>('/evidence', { method: 'POST', body: form });
};

export const reviewDocument = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return requestAPI<AIDocumentReview>('/documents/review', { method: 'POST', body: form });
};

export const listPollingStations = (q='') =>
  requestAPI<PollingStation[]>(`/readiness/stations${q ? `?q=${encodeURIComponent(q)}` : ''}`);
export const readinessDashboard = () => requestAPI<ReadinessDashboard>('/readiness/dashboard');
export const listReadinessInspections = (params:URLSearchParams=new URLSearchParams()) =>
  requestAPI<ReadinessInspection[]>(`/readiness/inspections${params.toString() ? `?${params.toString()}` : ''}`);
export const getReadinessInspection = (id:string) => requestAPI<ReadinessInspection & {items:ReadinessChecklistItem[]}>(`/readiness/inspections/${encodeURIComponent(id)}`);
export const saveReadinessDraft = (payload:{client_record_id:string;polling_station_id:string;inspection_type:string;remarks:string;offline_created_at:string|null;checklist:ReadinessChecklistItem[]}) =>
  requestAPI<{id:string;reference_number:string;status:string;server_version:number}>('/readiness/drafts',{method:'POST',body:JSON.stringify(payload)});
export const submitReadinessInspection = (id:string) => requestAPI<ReadinessInspection>(`/readiness/inspections/${encodeURIComponent(id)}/submit`,{method:'POST'});
export const listReadinessIssues = () => requestAPI<ReadinessIssue[]>('/readiness/issues');
export const listReadinessAssignees = (stationId:string) => requestAPI<ReadinessAssignee[]>(`/readiness/stations/${encodeURIComponent(stationId)}/officers`);
export const createReadinessIssue = (payload:{inspection_id:string;polling_station_id:string;description:string;severity:string;assigned_to:string|null;due_date:string|null}) =>
  requestAPI<ReadinessIssue>('/readiness/issues',{method:'POST',body:JSON.stringify(payload)});
export const updateReadinessIssue = (id:string,payload:Partial<Pick<ReadinessIssue,'status'|'assigned_to'|'due_date'>>) =>
  requestAPI<ReadinessIssue>(`/readiness/issues/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(payload)});
export const uploadReadinessEvidence = (file:File,inspectionId:string) => {
  const form=new FormData();form.append('file',file);form.append('inspection_id',inspectionId);
  return requestAPI<{id:string;evidence_reference:string;storage_object_path:string}>('/readiness/evidence',{method:'POST',body:form});
};

export interface InspectionReportFacts {
  vehicle_category: string;
  driver_count: number;
  passenger_count: number;
  document_statuses: string[];
  cash_items: number;
  goods_items: number;
}
export const generateInspectionReport = (facts: InspectionReportFacts) =>
  requestAPI<{text:string;review_required:boolean}>('/inspection-reports/draft',
    {method:'POST',body:JSON.stringify(facts)});

export interface InspectionDraftRecord {
  id:string; payload:Record<string,unknown>; version:number; status:'draft'|'completed';
  created_at:string; updated_at:string;
}
export const listInspectionDrafts=()=>requestAPI<InspectionDraftRecord[]>('/inspection-drafts');
export const createInspectionDraft=(body:{payload:Record<string,unknown>})=>
  requestAPI<InspectionDraftRecord>('/inspection-drafts',{method:'POST',body:JSON.stringify(body)});
export const updateInspectionDraft=(id:string,body:{payload:Record<string,unknown>;version:number;status:'draft'|'completed'})=>
  requestAPI<InspectionDraftRecord>('/inspection-drafts/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(body)});
export const deleteInspectionDraft=(id:string)=>
  requestAPI<{deleted:boolean}>('/inspection-drafts/'+encodeURIComponent(id),{method:'DELETE'});

export const savePhotoReview=(body:{inspection_id:string;evidence_id:string;outcome:'suspicious'|'not_detected';remarks:string})=>
  requestAPI<{id:string;outcome:string;created_at:string}>('/photo-reviews',{method:'POST',body:JSON.stringify(body)});
export interface DemoRegistryVehicle {
  registration:string;owner:string;type:string;model:string;driver_name?:string|null;
  registration_status:string;insurance_status:string;fitness_status:string;
}
export const lookupDemoVehicle=(suffix:string,registration:string)=>
  requestAPI<{vehicle:DemoRegistryVehicle}>(
    '/demo/vehicle-lookup?'+new URLSearchParams({suffix,registration}).toString()).then(r=>r.vehicle);

export interface PhotoReviewRecord {
  id:string; evidence_id:string; outcome:'suspicious'|'not_detected'; remarks:string; created_at:string;
}
export const listPhotoReviews=(inspectionId:string)=>
  requestAPI<PhotoReviewRecord[]>('/photo-reviews?'+new URLSearchParams({inspection_id:inspectionId}).toString());
export async function loadPhotoReviewImage(id:string):Promise<Blob> {
  if(!supabase||!clientEnv.aiServiceUrl)throw new APIRequestError('API is not configured.');
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)throw new APIRequestError('Sign in again to load report photos.');
  const response=await fetch(clientEnv.aiServiceUrl.replace(/\/+$/,'')+'/api/v1/photo-reviews/'+encodeURIComponent(id)+'/image',
    {headers:{Authorization:'Bearer '+data.session.access_token}});
  if(!response.ok)throw new APIRequestError('Could not load a report photo (HTTP '+response.status+').');
  return response.blob();
}

export interface GeneratedReport {
  id:string; inspection_id:string|null; registration:string; text:string; source:string; updated_at:string;
}
export const listGeneratedReports=()=>requestAPI<GeneratedReport[]>('/generated-reports');
export const saveGeneratedReport=(body:{report_id?:string;inspection_id?:string;registration:string;text:string;source:string})=>
  requestAPI<{id:string;updated_at:string}>('/generated-reports',{method:'POST',body:JSON.stringify(body)});

export interface InspectionSummary {total:number;under_review:number;referred:number;completed:number;draft:number;submitted:number}
export const getInspectionSummary=()=>requestAPI<InspectionSummary>('/inspections/summary');

export interface PoliceStationOption {id:string;name:string;district:string}
export const getPoliceStations=()=>requestAPI<PoliceStationOption[]>('/checkposts/stations');
export const createCheckpost=(body:{code:string;name:string;police_station_id:string;latitude:number;longitude:number})=>
  requestAPI<{id:string}>('/checkposts',{method:'POST',body:JSON.stringify(body)});
export const removeCheckpost=(id:string)=>requestAPI<{removed:boolean}>('/checkposts/'+encodeURIComponent(id),{method:'DELETE'});

export interface VehicleHistory {
  registration_number:string; vehicle_make:string|null; vehicle_model:string|null;
  vehicle_category:string|null; total_inspections:number;
  records:{inspection_id:string;reference_number:string;status:string;checkpost_name:string}[];
}
export const scanPlate=(file:File)=>{
  const form=new FormData();form.append('file',file);
  return requestAPI<{detected_plate_text:string;plate_confidence:number;processing_status:string}>('/anpr/detect',{method:'POST',body:form});
};
export const lookupInspectionHistory=(registration:string)=>
  requestAPI<VehicleHistory>('/inspections/history/by-registration',{
    method:'POST',body:JSON.stringify({registration_number:registration})
  });

export async function loadEvidenceContent(id:string):Promise<Blob>{
  if(!supabase||!clientEnv.aiServiceUrl)throw new APIRequestError('API is not configured.');
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)throw new APIRequestError('Sign in again to view evidence.');
  const response=await fetch(clientEnv.aiServiceUrl.replace(/\/+$/,'')+'/api/v1/evidence-repository/'+encodeURIComponent(id)+'/content',
    {headers:{Authorization:'Bearer '+data.session.access_token}});
  if(!response.ok)throw new APIRequestError('Evidence preview could not be loaded.');
  return response.blob();
}