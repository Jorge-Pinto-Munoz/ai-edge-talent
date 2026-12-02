/**
 * Vista previa del admin («Ver como»): los formularios funcionan para recorrer el flujo completo,
 * pero no llaman al servidor ni suben archivos. Nada queda guardado: solo lo registra la persona desde su cuenta.
 */
export const simOk = (what: string) => `Simulación: ${what} No se guardó nada (solo la persona puede registrarlo desde su cuenta).`;
export const SIM_PATH = "simulacion/";
