export const demoVehicles = [
  {registration_number:'KA14AB1234', vehicle_category:'Car', vehicle_make:'Maruti Suzuki', vehicle_model:'Swift', model_year:'2022', color:'White'},
  {registration_number:'KA15CD5678', vehicle_category:'Two-wheeler', vehicle_make:'Honda', vehicle_model:'Activa', model_year:'2021', color:'Silver'},
  {registration_number:'KA17EF9012', vehicle_category:'Light goods vehicle', vehicle_make:'Tata', vehicle_model:'Ace', model_year:'2023', color:'Blue'},
  {registration_number:'KA20GH3456', vehicle_category:'Passenger bus', vehicle_make:'Ashok Leyland', vehicle_model:'Viking', model_year:'2020', color:'Red'},
];
export function findDemoVehicle(registration:string){
  const key=registration.toUpperCase().replace(/[^A-Z0-9]/g,'');
  return demoVehicles.find(vehicle=>vehicle.registration_number===key);
}
