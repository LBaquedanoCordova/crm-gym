# Definición de producto – CRM Gimnasios (versión unificada de pago)

## 1. Resumen ejecutivo

**Qué es:** un CRM web para la gestión de gimnasios en Perú, concebido como producto **SaaS para venderse a terceros** (cada gimnasio es un cliente del CRM). Tiene un **núcleo común** a todos los negocios y **módulos activables/desactivables** por negocio. Opera **alojado en la nube 24/7** de forma centralizada, con envío automático de avisos por WhatsApp y emisión de boleta electrónica SUNAT.

**Qué problema resuelve:** los gimnasios pequeños suelen gestionar clientes, pagos y asistencia con cuadernos, hojas de cálculo o memoria. Esto genera pérdida de ingresos por membresías vencidas sin detectar, falta de control de morosidad, dificultad para saber quién entra y cuándo, y ausencia de información para tomar decisiones. Además, el envío manual de recordatorios depende de que alguien lo haga uno por uno, y muchos gimnasios no emiten comprobantes formales.

**Propuesta de valor:** centralizar en un solo lugar el control de **pagos y morosidad**, el **acceso y la asistencia**, la **gestión de clientes** y los **reportes/estadísticas**, con un sistema que trabaja solo en segundo plano: recuerda a los clientes su vencimiento, confirma los pagos y da la bienvenida a los nuevos, todo automático por WhatsApp. El gimnasio que lo necesite puede emitir boletas electrónicas válidas ante SUNAT, sin pagar nada adicional.

**Mensaje central:** _"Reduce tu morosidad y retén a tus clientes sin trabajo manual. Todo incluido, un solo pago."_

**Qué se mantiene del modelo presencial:** el cobro es **presencial en caja** (Yape/Plin/efectivo, sin tarjeta); el sistema solo registra el pago. No hay pasarela, ni cobro en línea, ni débito recurrente.

## 2. Público objetivo

**Segmento:** gimnasios **tradicionales** (pesas, máquinas y sala de cardio) de tamaño **pequeño**: 1 local, hasta ~200 clientes y 1-3 empleados. Ubicados en Perú.

**Modelo de cliente del CRM:** se vende a terceros desde el inicio. El que paga por el CRM es el dueño del gimnasio.

**Perfiles de usuario:**

- **Dueño/a:** responsable del negocio; necesita visión completa, incluidos reportes financieros y configuración.
- **Administrador/a:** gestiona la operación; acceso casi total salvo configuración sensible.
- **Recepcionista:** atención diaria en el mostrador (inscribir, cobrar, marcar ingresos, ver vencimientos) más algunos reportes básicos.

**Fuera de esta versión:** el **cliente final (socio)** no accede al sistema (portal/app del socio es fase futura). El rol de **entrenador** no se contempla.

## 3. Alcance

### 3.1 Qué hace

- Opera **alojado en la nube 24/7** de forma centralizada, con **entorno aislado por gimnasio**.
- Gestiona la ficha de clientes (socios) con su historial completo.
- Administra membresías (planes por tiempo, pase diario y congelamiento), con planes y precios configurables por cada negocio.
- Registra pagos manualmente (efectivo, Yape/Plin) y controla la caja (apertura, egresos, cierre y "quién cobró").
- Controla el acceso al local: valida la vigencia de la membresía y registra la asistencia. Soporta **lector QR** (hardware opcional del negocio).
- Detecta y lista morosos, clientes por vencer y clientes en riesgo de abandono.
- Ejecuta **tareas programadas** que disparan avisos automáticos sin intervención.
- Envía **automáticamente por WhatsApp**: recordatorio de vencimiento, confirmación de pago y mensaje de bienvenida al registrar un cliente nuevo.
- Facilita la comunicación manual con el cliente vía WhatsApp (`wa.me`) para avisos de riesgo de abandono y otros mensajes.
- Emite **boleta electrónica SUNAT** en caja al momento del pago presencial (**activable** por cada negocio; incluida en el plan).
- Ofrece dashboard y reportes exportables (Excel/CSV y PDF), incluyendo reportes avanzados (comparativos por período).
- Gestiona (de forma opcional/activable) un inventario básico de productos y sus ventas.
- Administra usuarios internos con roles fijos y deja un registro de auditoría.
- Realiza **respaldo automático diario** de los datos.

### 3.2 Qué NO hace (exclusiones explícitas)

- **No cobra en línea** ni integra pasarelas de pago (el cobro real ocurre por fuera; el sistema solo registra).
- **No tiene cobro recurrente/débito automático**; la renovación sigue siendo presencial.
- **No envía SMS ni correo automático** (el único canal automático es WhatsApp).
- **No permite envío libre de mensajes por WhatsApp API**; solo los 3 tipos automáticos del sistema. Los demás mensajes se envían por `wa.me` (manual).
- **No da acceso al socio final** (sin portal ni app del cliente).
- **No gestiona clases, reservas ni entrenadores.**
- **No controla al personal** (asistencia, turnos, sueldos del staff).
- **No gestiona equipos/máquinas ni su mantenimiento** (el inventario es solo de productos para vender).
- **No controla aforo** en tiempo real ni registra la salida del cliente (solo el ingreso).
- **No maneja pagos parciales/cuotas** (el pago es completo para activar la membresía).
- **No realiza devoluciones** de dinero (solo correcciones auditadas de pagos mal registrados).
- **No es multisede** (un solo local por negocio).
- **No emite factura** (solo boleta electrónica, y solo si el negocio la activa).
- **No registra datos de salud** del cliente.

### 3.3 Fases

**Lanzamiento:**

- Todos los módulos de núcleo: Clientes, Membresías, Pagos y caja, Acceso y asistencia, Comunicación (WhatsApp automático + wa.me), Reportes y dashboard, Usuarios/roles con auditoría, Plataforma (nube 24/7).
- Módulos opcionales/activables: Inventario y ventas, Facturación electrónica (boleta SUNAT).
- Respaldo automático diario incluido.
- Soporte por WhatsApp en horario de oficina. Onboarding con configuración inicial y capacitación básica.

**Fases futuras (el producto queda preparado para):**

- Aviso automático de riesgo de abandono por WhatsApp API.
- Integración de pasarela de pago para cobro en línea.
- Envío de SMS y correo automático.
- Portal/app para el socio final.
- Multisede: varias sedes por negocio, con datos compartidos o aislados configurables y dashboard comparativo entre sedes.
- Permisos configurables por negocio.
- Control de personal (asistencia, turnos, sueldos).
- Control de aforo (entrada/salida en tiempo real).
- Soporte a otros rubros (yoga, crossfit, spa, academias, etc.) y multimoneda.
- SLA formal de disponibilidad.

## 4. Módulos

| Módulo                  | Objetivo                                                        | Tipo (núcleo / opcional) | Depende de                                             | ¿Servicio externo?                     |
| ----------------------- | --------------------------------------------------------------- | ------------------------ | ------------------------------------------------------ | -------------------------------------- |
| Clientes                | Registrar y mantener la ficha e historial del socio             | Núcleo                   | —                                                      | No                                     |
| Membresías              | Definir planes y gestionar la membresía                         | Núcleo                   | Clientes                                               | No                                     |
| Pagos y caja            | Registrar cobros presenciales, descuentos, correcciones y caja  | Núcleo                   | Clientes, Membresías                                   | No                                     |
| Facturación electrónica | Emitir boleta SUNAT en caja                                     | Opcional / activable     | Pagos y caja                                           | **Sí (OSE/PSE)**                       |
| Acceso y asistencia     | Validar vigencia y registrar asistencia (incl. lector QR)       | Núcleo                   | Clientes, Membresías                                   | No (el lector QR es hardware opcional) |
| Comunicación            | Avisar al cliente por WhatsApp automático y wa.me               | Núcleo                   | Clientes, Membresías, Acceso y asistencia              | **Sí (WhatsApp API)**                  |
| Reportes y dashboard    | Indicadores, reportes avanzados y exportación                   | Núcleo                   | Clientes, Membresías, Pagos y caja, Acceso, Inventario | No                                     |
| Usuarios y roles        | Acceso del staff y auditoría                                    | Núcleo                   | —                                                      | No                                     |
| Inventario y ventas     | Productos, stock y ventas en caja                               | Opcional / activable     | Pagos y caja                                           | No                                     |
| Plataforma (nube)       | Sistema en línea 24/7, tareas programadas y respaldo automático | Núcleo (transversal)     | —                                                      | **Sí (alojamiento + dominio)**         |

## 5. Funcionalidades por módulo

Prioridad: **Imprescindible** (lanzamiento) · **Deseable** (lanzamiento si hay margen) · **Futura** (siguiente fase). Se marca **[Servicio externo]** cuando la funcionalidad requiere un servicio externo de pago.

### Clientes

- Alta de cliente con nombres/apellidos, documento (DNI/CE/Pasaporte), teléfono/WhatsApp, correo y fecha de nacimiento. **Imprescindible**
- Validación de documento según su tipo: DNI de 8 dígitos; carné de extranjería y pasaporte admiten hasta 12 caracteres alfanuméricos (sin exigir una longitud exacta, para no rechazar documentos válidos). **Imprescindible**
- Edición y consulta de la ficha del cliente. El **tipo y número de documento no son editables** tras la creación (identifican al cliente y sostienen pagos, renovaciones y asistencias); un dato mal ingresado se corrige dando de baja y recreando la ficha. **Imprescindible**
- Cada cliente tiene un **código corto legible** (p. ej. C-0001, correlativo por negocio) para identificarlo y compartir su ficha de forma amigable. **Imprescindible**
- Historial completo (membresías, pagos y asistencias). **Imprescindible**
- Búsqueda rápida del cliente por nombre o documento. **Imprescindible**

### Membresías

- Catálogo de planes por tiempo (mensual, trimestral, semestral, anual). La vigencia se cuenta en **meses calendario**: paga el 1/12 → vence el 31/12 (ingresar el 1/01 ya requiere pagar); paga el 1/02 → vence el 28/02; paga el 1/06 → vence el 30/06. Absorbe meses de 28/29/30/31 días sin sumar ni restar días por feriados (lo acordado con recepción se maneja fuera del sistema). **Imprescindible**
- Pase diario (walk-in): vigencia de un día. **Imprescindible**
- Planes y precios configurables por cada negocio. **Imprescindible**
- Una sola membresía activa por cliente. **Imprescindible**
- Congelamiento/pausa de membresía con sus reglas. **Imprescindible**
- Renovación de membresía (cliente existente que paga otro período). La fecha de inicio del nuevo período es el **día del pago** si la membresía ya venció; si aún está vigente (renovación anticipada), el nuevo período **encadena** tras el vencimiento actual, sin perder los días pagados. **Imprescindible**
- Descuentos/promociones (referidos, corporativos, estudiantes). **Imprescindible**
- Control de vencimientos: marcar por vencer y vencido/moroso. **Imprescindible**

### Pagos y caja

- Registro de pago **presencial** (efectivo, Yape/Plin). **Imprescindible**
- Recibo/comprobante interno no tributario. **Imprescindible**
- Apertura de caja con monto inicial. **Imprescindible**
- Registro de egresos de caja. **Imprescindible**
- Cierre/arqueo de caja diario. **Imprescindible**
- Registro de "quién cobró" (usuario que registró el pago). **Imprescindible**
- **Registro de pago confirmado ("pago seguro"):** antes de registrar, el sistema muestra un resumen (cliente, plan, vigencia resultante, medio y monto) y exige confirmación; el monto lo calcula el sistema desde el plan (no se teclea) y un mismo cobro no se duplica por doble clic. El inicio de la membresía es siempre el día del pago (no se permite fechar un pago en el pasado). **Imprescindible**
- Corrección/anulación de pago mal registrado (auditada, solo dueño/admin). Al anular, el sistema **revierte también la membresía** que ese pago activó o renovó, para que nunca quede una membresía activa sin su pago. **Imprescindible**
- Aplicación de descuentos (solo dueño/admin). **Imprescindible**
- **Boleta electrónica SUNAT emitida en caja** al momento del pago. **Imprescindible (si el negocio la activa)** · **[Servicio externo]** · activable por negocio
- Integración con pasarela de pago para cobro en línea. **Futura**

### Acceso y asistencia

- Registro de ingreso por búsqueda manual (nombre/documento). **Imprescindible**
- Registro de ingreso por **lector QR** (hardware opcional del negocio). **Deseable**
- Validación de vigencia de membresía al ingresar. **Imprescindible**
- Registro de asistencia (fecha/hora). **Imprescindible**
- Alerta a recepción si el cliente está vencido/moroso (ella decide dejar pasar). **Imprescindible**
- Aplicación del período de gracia. **Imprescindible**
- Estadísticas de asistencia (horas pico, frecuencia). **Imprescindible**
- Detección de clientes en riesgo de abandono. **Imprescindible**
- Control de aforo (entrada/salida en tiempo real). **Futura**

### Comunicación

- **WhatsApp automático**: recordatorio de vencimiento de membresía, en los días previos al vencimiento configurables por cada negocio (por defecto 2 avisos: a 7 y a 1 día antes). Tras el vencimiento no se envían recordatorios automáticos; el cliente pasa a la lista de morosos para contacto manual por `wa.me`. **Imprescindible** · **[Servicio externo]**
- **WhatsApp automático**: confirmación de pago/recibo al registrar el cobro en caja. **Imprescindible** · **[Servicio externo]**
- **WhatsApp automático**: mensaje de bienvenida al registrar un cliente nuevo. **Imprescindible** · **[Servicio externo]**
- Comunicación semiautomática por `wa.me` para aviso de riesgo de abandono y otros mensajes. **Imprescindible**
- Lista de a quién contactar (por vencer, morosos, riesgo de abandono). **Imprescindible**
- Seguimiento operativo del envío automático (cuántos mensajes se enviaron). **Imprescindible**
- Aviso automático de riesgo de abandono por WhatsApp API. **Futura**
- SMS y correo automático. **Futura**

### Reportes y dashboard

- Dashboard con ingresos del día/mes, clientes activos, asistencias del día/ocupación por horas y ventas de productos del día. **Imprescindible**
- Reporte de ingresos por período (día/semana/mes), separando membresías vs. productos. **Imprescindible**
- Reportes avanzados: comparativos por período. **Imprescindible**
- Reporte de clientes (altas, bajas, renovaciones). **Imprescindible**
- Reporte de morosidad / por vencer. **Imprescindible**
- Reporte de asistencia (horas pico, frecuencia). **Imprescindible**
- Reporte de retención/abandono. **Imprescindible**
- Reporte de caja (cierre diario, quién cobró). **Imprescindible**
- Reporte de inventario (stock, productos más vendidos). **Imprescindible** (si el módulo está activo)
- Filtro por rango de fechas. **Imprescindible**
- Exportación a Excel/CSV y PDF. **Imprescindible**
- Dashboard comparativo entre sedes. **Futura**

### Usuarios y roles

- Usuario y contraseña por cada empleado. **Imprescindible**
- Roles fijos predefinidos (dueño, administrador, recepcionista). **Imprescindible**
- Registro de auditoría de acciones (quién creó/editó/eliminó/cobró y cuándo). **Imprescindible**
- Permisos configurables por negocio. **Futura**
- Control de personal (asistencia, turnos, sueldos). **Futura**

### Inventario y ventas (opcional/activable)

- Catálogo de productos con precio y stock. **Imprescindible** (del módulo)
- Descuento automático de stock al vender. **Imprescindible** (del módulo)
- Alerta de stock bajo. **Imprescindible** (del módulo)
- Venta de productos registrada en la misma caja que las membresías. **Imprescindible** (del módulo)
- Compras/reposición y proveedores. **Futura**

### Plataforma (transversal)

- **Alojamiento en la nube + dominio** (sistema en línea 24/7). **Imprescindible** · **[Servicio externo]**
- **Entorno aislado por gimnasio-cliente.** **Imprescindible** · **[Servicio externo]**
- **Tareas programadas** (disparan avisos y procesos automáticos). **Imprescindible** · **[Servicio externo, incluido en alojamiento]**
- **Respaldo automático diario.** **Imprescindible** · **[Servicio externo, incluido en alojamiento]**
- Español (Perú), zona horaria de Lima y formato de fecha local. **Imprescindible**

## 6. Roles y permisos

| Rol             | Qué puede ver                                        | Qué puede hacer                                                                                                                                                                                                                                   |
| --------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dueño/a         | Todo, incluidos reportes financieros y configuración | Todo: configurar planes/precios, aplicar descuentos, corregir/anular pagos, gestionar usuarios, exportar respaldos, operar caja, activar/desactivar módulos opcionales (inventario, boleta electrónica)                                           |
| Administrador/a | Casi todo                                            | Operación completa salvo configuración sensible (eliminar datos, cambiar precios); puede aplicar descuentos y corregir pagos                                                                                                                      |
| Recepcionista   | Operación diaria y algunos reportes básicos          | Inscribir y editar clientes, cobrar membresías/productos, emitir boleta/recibo en caja, marcar ingresos, ver vencimientos y morosos; **no** aplica descuentos ni corrige pagos; **no** accede a configuración ni a reportes financieros completos |

## 7. Flujos principales

**Alta de cliente:** recepción busca si ya existe → si no, crea la ficha (nombres, documento, teléfono/WhatsApp, correo, fecha de nacimiento) → asigna un plan → registra el pago completo → la membresía queda activa con su fecha de vencimiento → **el sistema envía automáticamente el mensaje de bienvenida por WhatsApp**.

**Venta/renovación de membresía:** se ubica al cliente → se selecciona el plan (o se renueva el actual) → si corresponde, dueño/admin aplica descuento → el sistema muestra el **resumen para confirmar** (cliente, plan, vigencia resultante, medio y monto) → al confirmar, se registra el pago completo y se calcula el período (inicio = día del pago; en renovación anticipada encadena tras el vencimiento) → se emite boleta electrónica (si el negocio la tiene activa) o recibo interno → **el sistema envía automáticamente la confirmación de pago por WhatsApp**.

**Cobro (pago):** recepción selecciona cliente, plan y medio (efectivo o Yape/Plin) → el sistema calcula el monto y muestra el resumen a confirmar → al confirmar, el pago queda asociado al cliente y al usuario que cobró, activa/renueva la membresía con su período y suma a la caja del día → si el negocio tiene boleta activa, se emite la boleta electrónica SUNAT; si no, se muestra/imprime el recibo interno → **confirmación automática por WhatsApp**.

**Recordatorio de vencimiento (automático):** una **tarea programada** revisa a diario los próximos vencimientos → **el sistema envía automáticamente el recordatorio por WhatsApp** al cliente.

**Ingreso al local:** recepción ubica al cliente por nombre/documento o **el cliente escanea su QR en el lector** (opcional) → el sistema valida la vigencia → si está vigente, registra la asistencia y permite el paso → si está vencido, muestra alerta: dentro del día de gracia deja decidir a recepción; pasado el día de gracia, se alerta/bloquea.

**Aviso de riesgo de abandono:** el sistema arma la lista de clientes sin asistir (7 días) → el staff los contacta por `wa.me` (semiautomático).

**Congelamiento de membresía:** dueño/admin selecciona al cliente → **solo si a la membresía le quedan 7 días o más de vigencia** indica los días a congelar (máx. 7 por período) → el sistema extiende el vencimiento por esos días → queda registrado en el historial. Si quedan menos de 7 días, la opción no está disponible. Al **reanudar** (o al renovar) se cuentan solo los días realmente usados de la pausa y se **devuelven** los no usados: reanudar el mismo día deja el vencimiento como estaba antes de congelar.

**Corrección de pago mal registrado:** dueño/admin ubica el pago → lo anula/corrige → el sistema **revierte la membresía** que ese pago había activado o renovado (la deja sin efecto si fue una activación, o restaura el período anterior si fue una renovación) → el cambio queda en el registro de auditoría y se refleja en el cierre de caja.

**Cierre de caja:** al abrir el turno se registra el monto inicial → durante el día se registran cobros y egresos → al cerrar, el sistema muestra el total esperado para el arqueo, con el detalle de quién cobró.

**Venta de producto (módulo opcional):** recepción selecciona el/los producto(s) y la cantidad → el sistema calcula el total (el precio lo pone el producto, no se teclea) y muestra el resumen a confirmar → al confirmar, se descuenta el stock y el importe suma a la caja del día con su recibo correlativo y quién cobró; si el stock queda bajo, se muestra alerta. La venta de productos y el cobro de membresías son operaciones **separadas** (no se combinan en un mismo comprobante). Si el negocio tiene la boleta activa y la venta identifica al cliente con su documento, se emite boleta electrónica; de lo contrario, recibo interno. Anular una venta (dueño/admin, con la caja abierta) **restaura el stock**.

## 8. Reglas de negocio

- **Activación de membresía:** el pago debe ser **completo**; no hay pagos parciales ni cuotas. La activación y la renovación **solo** ocurren a través del cobro; nunca se activa una membresía sin su pago.
- **Vigencia:** se cuenta en **meses calendario** y el último día válido es inclusive (paga el 1 → vence el último "mismo día" del período; ingresar al día siguiente ya requiere pagar). No se suman ni restan días por feriados.
- **Inicio del período = día del pago.** No se permite registrar un pago con fecha anterior a hoy. En una renovación anticipada (la membresía aún vigente), el nuevo período encadena tras el vencimiento actual. Si la membresía está congelada, primero se devuelven los días de pausa no usados y el nuevo período encadena tras ese vencimiento ya reconciliado.
- **Una membresía activa** por cliente a la vez.
- **Período de gracia:** 1 día tras el vencimiento; el cliente ingresa con alerta y, pasado ese día, se alerta/bloquea.
- **Congelamiento:** solo si a la membresía le quedan **7 días o más** de vigencia; máximo 7 días por período; **extiende** la fecha de vencimiento por esos días; solo lo autoriza dueño/admin. Al reanudar o renovar se **devuelven** los días de pausa no usados (solo cuentan los días realmente congelados).
- **Riesgo de abandono:** cliente que lleva **7 días** sin asistir.
- **Descuentos:** solo dueño/admin pueden aplicarlos (recepción no).
- **Documento del cliente:** el tipo y número de documento no se editan tras crear la ficha.
- **Corrección/anulación de pagos:** solo dueño/admin; queda en auditoría. **No hay devolución de dinero**; anular es una corrección que, además, revierte la membresía que el pago había activado o renovado.
- **Morosidad:** un cliente vencido queda marcado como moroso/vencido y su ingreso se restringe según el período de gracia.
- **Caja:** se abre con monto inicial, admite egresos y se cierra con arqueo diario; cada movimiento registra al usuario responsable.
- **Boleta electrónica:** se emite en caja al momento del pago presencial; es **activable por cada negocio** (incluida en el plan, sin costo extra). Requiere identificar al cliente con su documento: si el cobro o la venta no identifica a un cliente con documento, se entrega **recibo interno** no tributario (igual que para el negocio que no la active). La boleta nunca retrasa ni bloquea la caja: el recibo se entrega al instante y la boleta se emite enseguida de forma automática; si el servicio externo falla, se reintenta solo y la boleta queda visible para reemitir, sin afectar la operación.
- **WhatsApp automático:** solo los 3 tipos definidos por el sistema (recordatorio de vencimiento, confirmación de pago y bienvenida). No se permite envío libre por API. Los demás mensajes (riesgo de abandono, otros) se envían por `wa.me` (manual).
- **Recordatorios de vencimiento:** se envían únicamente antes del vencimiento, en los días previos configurables por cada negocio (por defecto a 7 y a 1 día antes), con un máximo de 2 avisos automáticos por período y sin repetir el mismo aviso. No se envían a diario ni después del vencimiento: el cliente vencido pasa a seguimiento manual por `wa.me`, para no hostigar al cliente.
- **Respaldo:** automático diario; responsabilidad del proveedor del CRM.
- El cobro **siempre es presencial**; el sistema nunca cobra en línea.

## 9. Modelo multinegocio y escalabilidad

- **Venta a terceros:** cada gimnasio-cliente tiene su **entorno aislado** (datos y hosting).
- **Núcleo + módulos activables:** todos los negocios comparten el núcleo; funcionalidades como **Inventario y ventas** y **Facturación electrónica** se activan o desactivan por negocio.
- **Configuración por negocio:** cada gimnasio define sus propios **planes y precios**.
- **Modelo de ingresos del CRM:** suscripción mensual por gimnasio (un solo plan).
- **Preparado para crecer (fase futura):** multisede por negocio (datos compartidos o aislados configurables), **dashboard comparativo entre sedes**, **permisos configurables por negocio**, soporte a **otros rubros** (yoga, crossfit, spa, academias) y **multimoneda**.

## 10. Consideraciones para Perú

- **Moneda:** Soles (S/) únicamente; multimoneda queda como fase futura.
- **Documentos de identidad:** DNI, Carné de Extranjería (CE) y Pasaporte.
- **Medios de pago:** efectivo y Yape/Plin, **presenciales** (sin tarjeta, sin cobro en línea). El sistema solo registra.
- **Comprobantes:** el sistema emite **boleta electrónica** (con DNI) válida ante SUNAT, a través de un proveedor autorizado (OSE/PSE), cuando el negocio activa esta funcionalidad. **No se emite factura.** Para el negocio que no la active, se mantiene el **recibo interno no tributario**.
- **WhatsApp:** el envío automático usa la **API oficial de WhatsApp Business**, sujeta a las reglas de la plataforma (ver sección 12).
- **Idioma y zona horaria:** español (Perú), zona horaria de Lima y formato de fecha local, relevantes para vencimientos, tareas programadas y reportes.

## 11. Métricas e indicadores

**Dashboard (pantalla de inicio):**

- Ingresos del día y del mes.
- Clientes activos (membresías vigentes).
- Asistencias del día y ocupación por horas.
- Ventas de productos del día.

**Reportes:**

- Ingresos por período (día/semana/mes), separando membresías vs. productos.
- Reportes avanzados: comparativos por período.
- Clientes: altas, bajas y renovaciones.
- Morosidad / clientes por vencer.
- Asistencia: horas pico y frecuencia.
- Retención / abandono.
- Caja: cierre diario y quién cobró.
- Inventario: stock y productos más vendidos (si el módulo está activo).
- Seguimiento de envíos automáticos de WhatsApp (cuántos recordatorios, confirmaciones y bienvenidas se enviaron).
- Todos filtrables por rango de fechas y exportables a Excel/CSV y PDF.

## 12. Riesgos y supuestos validados

**Supuestos validados:**

- El cobro se mantiene **presencial**; no se requiere pasarela ni cobro en línea.
- La **boleta electrónica** cubre la necesidad de comprobante formal (no se usa factura).
- El canal automático único es **WhatsApp**; SMS y correo quedan fuera.
- El respaldo **automático diario** es responsabilidad del proveedor del CRM.
- El sistema **no registra datos de salud** del cliente.

**Riesgos:**

- **Dependencia del registro manual de pagos:** la exactitud de la caja depende de que el staff registre correctamente cada cobro y egreso. No hay forma automática de verificar (no hay cobro en línea).
- **Reglas de WhatsApp API (Meta):** el envío automático requiere número dedicado, verificación de empresa, **plantillas aprobadas** y respeta la **ventana de 24 horas**. Una plantilla rechazada o una cuenta observada puede interrumpir los avisos automáticos.
- **Disponibilidad del servicio de hosting:** si el alojamiento en la nube presenta una interrupción, ningún gimnasio-cliente puede operar hasta que se restablezca. El respaldo automático diario mitiga la pérdida de datos, pero no la interrupción del servicio.

## 13. Glosario

- **CRM:** sistema para gestionar la relación con los clientes del gimnasio (datos, pagos, asistencia, comunicación).
- **Socio / cliente final:** persona inscrita en el gimnasio.
- **Gimnasio-cliente:** el gimnasio que contrata y usa el CRM.
- **Membresía:** derecho de acceso del socio durante un período o modalidad (mensual, pase diario, etc.).
- **Pase diario (walk-in):** ingreso por un solo día con pago puntual.
- **Congelamiento:** pausa temporal de la membresía que extiende su vencimiento.
- **Período de gracia:** días posteriores al vencimiento en que aún se permite el ingreso con alerta.
- **Moroso / vencido:** cliente cuya membresía venció y no ha renovado.
- **Riesgo de abandono:** cliente que lleva varios días sin asistir (7 días en este producto).
- **Caja:** control del dinero del día (apertura, cobros, egresos y cierre/arqueo).
- **Arqueo:** verificación del dinero en caja contra lo registrado por el sistema.
- **Recibo interno:** comprobante no tributario emitido por el sistema.
- **Boleta electrónica:** comprobante de pago electrónico (con DNI) válido ante SUNAT.
- **OSE/PSE:** proveedor autorizado para la emisión de comprobantes electrónicos ante SUNAT.
- **wa.me:** enlace de WhatsApp que abre un chat con un mensaje predefinido, sin usar la API de pago.
- **WhatsApp Business API:** servicio oficial que permite el envío automático de mensajes por WhatsApp (de pago).
- **Tarea programada:** proceso que el sistema ejecuta solo a una hora fija (p. ej., enviar recordatorios).
- **Plantilla (WhatsApp):** mensaje preaprobado por la plataforma que puede enviarse automáticamente.
- **Alojamiento en la nube:** servicio que mantiene el sistema en línea 24/7.
- **Núcleo:** conjunto de módulos presentes en todos los negocios.
- **Módulo opcional/activable:** funcionalidad que cada negocio puede activar o desactivar.
- **Multinegocio:** capacidad del CRM de servir a varios negocios con datos aislados.
- **Multisede:** varias sedes de un mismo negocio (fase futura).
- **Entorno aislado:** cada gimnasio-cliente tiene su propio espacio de hosting y datos, separado de los demás.

---

## 14. Servicios externos y su costo

Costos **referenciales** para el mercado peruano (pyme, 2026); varían según proveedor y negociación. No se nombran proveedores.

| Servicio externo                           | Qué habilita                                                                     | Tipo de costo                                          | Rango referencial (S/)                         | Quién lo asume                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------- |
| Alojamiento en la nube + dominio (por gym) | Sistema en línea 24/7, entorno aislado, tareas programadas y respaldo automático | Mensual por gym (+ dominio anual)                      | ~S/15–40 /gym /mes + ~S/40–70 /año (dominio)   | El proveedor del CRM (incluido en la mensualidad) |
| WhatsApp Business API                      | Envío automático de recordatorios, confirmaciones y bienvenidas                  | Por conversación (+ posible mensualidad de plataforma) | ~S/10–40 /gym /mes (solo mensajes del sistema) | El proveedor del CRM (incluido en la mensualidad) |
| Facturación electrónica (OSE/PSE)          | Emisión de boleta electrónica SUNAT                                              | Tarifa plana mensual por gym que la active             | ~S/20–70 /gym /mes                             | El proveedor del CRM (incluido en la mensualidad) |

> **Nota:** el **hardware de acceso (lector QR)** no es un servicio externo recurrente, sino una **compra única** que realiza el gimnasio si lo desea (referencial ~S/100–300).
>
> **Control de costos:** el proveedor del CRM define internamente un **costo máximo aceptable por gimnasio** (margen mínimo) como métrica de negocio. Si los costos de un gimnasio superan ese umbral, se revisa caso a caso. Esta métrica no es visible para el gimnasio-cliente.

## 15. Plan incluido

Un solo plan. Todo incluido.

| Capacidad                                                             | Incluido |
| --------------------------------------------------------------------- | -------- |
| CRM completo (clientes, membresías, caja, acceso, reportes avanzados) | Sí       |
| Alojamiento en la nube 24/7 con entorno aislado                       | Sí       |
| Respaldo automático diario                                            | Sí       |
| Cobro presencial (Yape/Plin/efectivo) con registro                    | Sí       |
| Recibo interno no tributario                                          | Sí       |
| WhatsApp automático: recordatorio de vencimiento                      | Sí       |
| WhatsApp automático: confirmación de pago                             | Sí       |
| WhatsApp automático: bienvenida a nuevo cliente                       | Sí       |
| Comunicación por `wa.me` (manual)                                     | Sí       |
| Boleta electrónica SUNAT (activable por negocio)                      | Sí       |
| Inventario y ventas (activable por negocio)                           | Sí       |
| Lector QR para acceso (hardware opcional del negocio)                 | Sí       |
| Tareas programadas                                                    | Sí       |
| Exportación de datos (Excel/CSV, PDF)                                 | Sí       |
| Configuración inicial + capacitación básica                           | Sí       |
| Soporte por WhatsApp en horario de oficina                            | Sí       |

## 16. Estrategia comercial y pricing

**Precio:** **S/149 /mes** por gimnasio. Suscripción mensual. No hay plan anual ni pago único.

**Qué incluye:** todo lo listado en la sección 15. No hay módulos de pago adicionales ni complementos separados. La boleta electrónica y el inventario son activables sin costo extra.

**Onboarding incluido:** al contratar, el proveedor del CRM realiza la **configuración inicial del sistema** (planes, membresías, datos base del negocio) y una **capacitación básica** (presencial o remota) para que el gimnasio arranque operando.

**Soporte incluido:** atención por **WhatsApp en horario de oficina** (lunes a viernes 9:00–18:00, sábados 9:00–13:00).

**Disponibilidad:** el sistema opera 24/7 con **mejor esfuerzo**. No se ofrece SLA formal de disponibilidad en esta versión.

**Cómo comunicar el valor:**

- **Headline (beneficio medible):** _"Reduce tu morosidad y retén a tus clientes sin trabajo manual."_
- **Soporte (simplicidad):** _"Todo incluido en un solo pago: sistema en la nube, avisos automáticos por WhatsApp, boleta electrónica y soporte. S/149 al mes."_
- Hablar de **resultados**, no de servicios: el gimnasio cobra a tiempo y no pierde clientes, sin que nadie tenga que enviar mensajes a mano.
- Evitar listar costos externos sueltos: el cliente ve **un solo precio**.

---

## Pendientes para fases futuras

| Pendiente                      | Notas                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Términos de servicio           | Definir responsabilidad sobre datos, aislamiento, eliminación al dar de baja. Requiere asesoría legal.  |
| SLA formal                     | Definir porcentaje de disponibilidad garantizado cuando el negocio crezca y haya equipo de operaciones. |
| Aviso de abandono automático   | Automatizar por WhatsApp API el aviso a clientes en riesgo de abandono (hoy es por wa.me manual).       |
| Gestión de protección de datos | Evaluar cumplimiento más formal de Ley 29733 si se reincorporan datos sensibles en el futuro.           |
