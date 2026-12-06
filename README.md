# Laboratorio técnico U3 – Pipeline CI/CD con seguridad y monitoreo

Fundamentos DevOps · Universidad de La Sabana · 2026  
Autor: José Haider Barreto (JHBOGameDev)  
Repositorio: https://github.com/JHBOGameDev/devops-lab-u3

Aplicación web mínima (Node.js + Express) con un pipeline completo:

- **CI en GitHub Actions:** pruebas, análisis estático (SonarQube Cloud), dependencias (Snyk) y vulnerabilidades (Trivy).
- **CD en Jenkins:** construye la imagen Docker, la publica en DockerHub y la **despliega en Kubernetes** (minikube).
- **Monitoreo:** Prometheus y Grafana (Helm) con un dashboard propio y reglas de alerta.

## 1. Flujo CI/CD

```mermaid
flowchart LR
    A[Desarrollador<br/>git push] --> B[GitHub Actions: CI]
    B --> B1[npm ci + pruebas]
    B1 --> B2[SonarQube Cloud]
    B2 --> B3[Snyk]
    B3 --> B4[Trivy]
    B4 -.->|manual: Build Now| C[Jenkins: CD]
    C --> C1[Clonar repo]
    C1 --> C2[docker build]
    C2 --> C3[docker push<br/>DockerHub]
    C3 --> C4[kubectl apply<br/>+ set image]
    C4 --> D[Kubernetes<br/>minikube]
    D --> E[Prometheus]
    E --> F[Grafana<br/>dashboard y alertas]
```

El CI se dispara solo con cada `push` o `pull request` a `main`. El CD se lanza manualmente (*Build Now*) porque Jenkins corre en un contenedor local sin URL pública para recibir webhooks.

## 2. Estructura del repositorio

| Ruta | Función |
|---|---|
| `app.js`, `server.js` | Aplicación Express (`/` y `/health`) |
| `app.test.js` | 4 pruebas unitarias (Jest y Supertest) |
| `.github/workflows/ci.yml` | Pipeline de CI |
| `Jenkinsfile` | Pipeline de CD con despliegue en Kubernetes |
| `Dockerfile` | Empaquetado de la aplicación |
| `k8s/00-namespace.yaml`, `10-deployment.yaml`, `20-service.yaml` | Manifiestos de Kubernetes (numerados para garantizar el orden) |
| `monitoring/dashboard.json` | Dashboard de Grafana importable |
| `monitoring/alert-rules.yaml` | Reglas de alerta (PrometheusRule) |
| `sonar-project.properties` | Configuración de SonarQube Cloud |
| `docs/img/` | Capturas de evidencia |

## 3. Pipeline CI (`ci.yml`)

1. Checkout del código.
2. Node.js 20 con caché de npm.
3. `npm ci`.
4. Pruebas con cobertura (`npm test`).
5. Análisis estático con **SonarQube Cloud**.
6. Dependencias con **Snyk** (`--dev --severity-threshold=low`), informativo (`continue-on-error`).
7. Escaneo del repositorio con **Trivy** (HIGH y CRITICAL), informativo (`exit-code: '0'`).

Los pasos de Sonar y Snyk se omiten si falta el secreto (`SONAR_TOKEN`, `SNYK_TOKEN`).

## 4. Pipeline CD (`Jenkinsfile`)

| Stage | Acción |
|---|---|
| Clonar repositorio | `checkout scm` |
| Construir imagen Docker | `docker build` con etiquetas `BUILD_NUMBER` y `latest` |
| Publicar imagen en DockerHub | `docker login` con credencial de Jenkins y `docker push` |
| Desplegar en Kubernetes | `kubectl apply -f k8s/`, `kubectl set image` con la etiqueta del build y `kubectl rollout status` |
| Verificar despliegue | `kubectl get pods,svc` y la imagen desplegada |

**Cómo llega Jenkins al clúster.** Jenkins corre en un contenedor Docker con el socket de Docker montado. Para desplegar:
- Se conectó el contenedor a la red `minikube` (`docker network connect`).
- Se instaló `kubectl` (v1.35.1, igual que el clúster) dentro del contenedor.
- El acceso se entrega con un `kubeconfig` guardado como **credencial de tipo Secret file** (`kubeconfig-minikube`), fuera del repositorio. Jenkins enmascara su ruta en los logs.

El despliegue es una **actualización progresiva**: los pods nuevos pasan a `Running` mientras los anteriores quedan en `Terminating`.

## 5. Kubernetes

- **Namespace** `devops-lab`, 2 réplicas de la aplicación.
- **Recursos:** requests 50m de CPU y 64 MiB; límites 200m y 128 MiB.
- **Sondas** de lectura y de vida sobre `/health`.
- **Seguridad:** el contenedor corre como usuario no root (`runAsNonRoot`, uid 1000).
- **Servicio** `NodePort` en el puerto 30080.
- Clúster: minikube con Kubernetes v1.35.1.

**Orden de los manifiestos.** El primer `kubectl apply -f k8s/` falló porque aplica los archivos en orden alfabético y `deployment.yaml` iba antes que `namespace.yaml`. Se numeraron los archivos (`00-`, `10-`, `20-`) para que el namespace se cree primero.

## 6. Informe de seguridad

### 6.1 SonarQube Cloud (análisis estático)

El análisis se ejecuta en el CI y analiza los archivos `app.js`, `server.js` y `app.test.js`, con la cobertura de Jest.

| Métrica | Resultado (análisis inicial, commit `35c0ac5`) |
|---|---|
| Quality gate | **Passed** (perfil *Sonar way*) |
| Issues de seguridad | **0** (calificación A) |
| Fiabilidad y mantenibilidad | 0 issues (calificación A) |
| Cobertura | **66,7 %** (8 de 12 líneas) |
| Dependency risks | **6** (calificación C) |

Los 6 *dependency risks* son dependencias **transitivas de desarrollo**, todas provenientes de Jest:

| Paquete | Riesgo | CVSS | Etiqueta de Sonar |
|---|---|---|---|
| `cross-spawn@7.0.6` | Inyección de comandos (×2) y de argumentos | 9,2 · 8,3 · 8,1 | Medium |
| `minimatch@3.1.5` | Consumo asimétrico de recursos | 6,9 | Low |
| `picomatch@2.3.2` | Complejidad de expresión regular | retirado (*withdrawn*) | Info |
| `braces@3.0.3` | Recursión no controlada | retirado (*withdrawn*) | Info |

Sonar etiqueta como *Medium* los tres de `cross-spawn` aunque su CVSS sea alto o crítico: la etiqueta de severidad de Sonar y el puntaje CVSS son clasificaciones distintas. Estos resultados corresponden al primer análisis, anterior a la corrección de `cross-spawn` descrita en la sección 6.2. Las capturas `03b` y `04b` de la sección 9.2 muestran el análisis posterior a esa corrección, para comparar ambos momentos.

La cobertura no llega al 100 % porque `server.js` (el arranque con `listen`) no se prueba: Jest solo carga `app.js`.

### 6.2 Snyk (dependencias)

El primer análisis, **sin** `--dev` (solo producción), probó 68 dependencias y reportó **0 issues**. Al incluir las dependencias de desarrollo (`--dev`), Snyk analizó 348 dependencias y reportó **6 issues**:

| Severidad | Problema | Paquete | Corrección indicada por Snyk |
|---|---|---|---|
| Crítica | Command Injection (×2) | `cross-spawn@7.0.6` | 7.1.0 / 7.1.1 |
| Alta | Arbitrary Argument Injection | `cross-spawn@7.0.6` | 7.1.0 |
| Media | Asymmetric Resource Consumption | `minimatch@3.1.5` | 11.0.1 |
| Media | Incorrect Regular Expression | `picomatch@2.3.2` | actualizar `jest` a 30.3.0 |
| Media | Missing Release of Resource | `inflight@1.0.6` | sin parche directo |

Los seis provienen de dependencias **transitivas de Jest** (herramienta de pruebas), y no se incluyen en la imagen final, que se instala con `npm ci --omit=dev`.

**Corrección aplicada.** Se forzó `cross-spawn` a una versión corregida con `overrides` en `package.json` (de 7.0.6 a 7.1.2). Las 4 pruebas siguieron pasando.

| | Antes | Después |
|---|---|---|
| Issues totales | 6 | **3** |
| Críticos | 2 | **0** |
| Altos | 1 | **0** |
| Medios | 3 | 3 |
| Rutas vulnerables | 9 | 6 |

**Riesgo residual y recomendaciones.** Quedan 3 hallazgos medios en herramientas de prueba (`inflight`, `minimatch`, `picomatch`). Se recomienda actualizar a Jest 30, que resolvería `picomatch`, y reemplazar `glob@7`, que arrastra `inflight` y `minimatch` y no tiene actualización directa. No se forzó `minimatch` a la v11 porque `glob@7` depende de la serie 3.x y probablemente se rompería. Se mantiene el análisis con `--dev` como paso informativo.

### 6.3 Trivy

Escanea el repositorio (dependencias y configuración) en el CI, en modo informativo. El resultado está en la captura 07.

### 6.4 Seguridad de la propia herramienta de CD

La página de administración de Jenkins mostró avisos de seguridad publicados para su versión (2.541.3) y varios plugins. Para este laboratorio, que corre en un equipo local, no se actualizó Jenkins para no arriesgar el despliegue con el plazo encima, pero se deja anotado: las herramientas del pipeline también envejecen y deben actualizarse. Además, el `kubeconfig` entregado a Jenkins da acceso de administrador al clúster, por lo que se guarda como credencial secreta y fuera del repositorio.

## 7. Monitoreo

Se instaló **kube-prometheus-stack** con Helm (release `monitoring`, namespace `monitoring`): Prometheus, Alertmanager, Grafana, `kube-state-metrics` y el exportador de nodo.

### 7.1 Dashboard "Devops Lab U3"

Dashboard propio, versionado en `monitoring/dashboard.json`, con 4 paneles:

| Panel | Consulta (resumen) |
|---|---|
| Pods listos | `sum(kube_pod_status_ready{namespace="devops-lab",condition="true"})` |
| Reinicios de contenedores | `sum(kube_pod_container_status_restarts_total{namespace="devops-lab"})` |
| Memoria por pod | `sum(container_memory_working_set_bytes{namespace="devops-lab"}) by (pod)` |
| CPU por pod | `sum(rate(container_cpu_usage_seconds_total{namespace="devops-lab"}[5m])) by (pod)` |

**Un hallazgo.** Los dashboards prediseñados del stack mostraban *No data* para el uso de CPU y memoria, aunque las cuotas sí aparecían. Una consulta en Explore demostró que las métricas existían, pero sin la etiqueta de contenedor que esos paneles filtran. Por eso las consultas propias no filtran por contenedor.

**Sobre los 2 reinicios.** Corresponden al apagado del equipo que aloja el clúster: ambos contenedores terminaron con código 137 con dos segundos de diferencia, el 2 de diciembre a las 22:33, y se recrearon al encender el clúster el 4 de diciembre a las 18:17. El panel detectó el evento.

### 7.2 Alertas

`monitoring/alert-rules.yaml` define dos reglas (PrometheusRule):

| Alerta | Condición |
|---|---|
| `DevopsLabPodsNoListos` | Menos de 2 pods listos durante 1 minuto |
| `DevopsLabMemoriaAlta` | Un pod usa más de 100 MiB durante 2 minutos (el límite es 128 MiB) |

Para comprobar el flujo se redujo el deployment a 1 réplica. La alerta pasó de *Pending* a *Firing*, y el panel *Pods listos* cayó a 1. Después se restauró a 2.

## 8. Herramientas utilizadas y justificación

| Herramienta | Fase | Justificación |
|---|---|---|
| GitHub / GitHub Actions | Código y CI | Integrado al repositorio, sin servidores que administrar |
| Jest + Supertest | Pruebas | Estándar en Node.js; prueban la API sin levantar el servidor |
| SonarQube Cloud | Calidad y seguridad | Análisis estático gratuito para repositorios públicos; mide cobertura |
| Snyk | Seguridad | Detecta vulnerabilidades en dependencias, con ruta y corrección sugerida |
| Trivy | Seguridad | Escanea dependencias y configuración sin cuenta adicional |
| Docker | Empaquetado | Imagen inmutable y reproducible |
| Jenkins | CD | Permite definir el despliegue como código y controlar el entorno |
| DockerHub | Registro | Registro público y simple |
| Kubernetes (minikube) | Despliegue | Clúster local con las mismas APIs que uno en producción |
| Helm | Instalación | Instala todo el stack de monitoreo con un comando |
| Prometheus + Grafana | Monitoreo | Recolección de métricas y visualización; Alertmanager para avisos |

## 9. Evidencias

### 9.1 CI en GitHub Actions
![Historial](docs/img/01-actions-historial.png)
![Pasos del job](docs/img/02-actions-job-pasos.png)

### 9.2 Seguridad
**SonarQube Cloud, análisis inicial (antes de la corrección de `cross-spawn`)**

![SonarQube Summary, análisis inicial](docs/img/03a-sonar-summary.png)
![SonarQube dependency risks, análisis inicial](docs/img/04a-sonar-issues.png)

**SonarQube Cloud, análisis posterior (después de la corrección)**

![SonarQube Summary, después](docs/img/03b-sonar-summary-despues.png)
![SonarQube dependency risks, después](docs/img/04b-sonar-issues-despues.png)

**Snyk**

![Snyk antes (1)](docs/img/05a-snyk-resultado.png)
![Snyk antes (2)](docs/img/05b-snyk-resultado.png)
![Snyk después (1)](docs/img/05c-snyk-despues.png)
![Snyk después (2)](docs/img/05d-snyk-despues.png)
![Panel de Snyk](docs/img/06-snyk-panel.png)

**Trivy**

![Trivy](docs/img/07-trivy.png)

### 9.3 Kubernetes
![Pods y servicio](docs/img/08-k8s-pods.png)
![Aplicación en el navegador](docs/img/09-app-navegador.png)

### 9.4 Monitoreo
![Pods de monitoreo](docs/img/10-monitoring-pods.png)
![CPU y memoria](docs/img/11-grafana-cpu-memoria.png)
![Estado de pods](docs/img/12-grafana-estado-pods.png)
![Regla de alerta](docs/img/13-alerta-regla.png)
![Alerta disparada](docs/img/14a-alerta-disparada.png)
![Alerta en Grafana](docs/img/14b-alerta-disparada-grafana.png)

### 9.5 CD con Jenkins
![Stages de Jenkins](docs/img/15-jenkins-stages.png)
![Console Output](docs/img/16-jenkins-console.png)
![DockerHub](docs/img/17-dockerhub.png)
![Pods tras el despliegue](docs/img/18-k8s-despliegue-jenkins.png)

## 10. Cómo reproducirlo

```bash
# Clúster y aplicación
minikube start
kubectl apply -f k8s/

# Monitoreo
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace
kubectl apply -f monitoring/alert-rules.yaml
kubectl port-forward -n monitoring svc/monitoring-grafana 3000:80   # importar monitoring/dashboard.json
```

**CI:** crear los secretos `SONAR_TOKEN` y `SNYK_TOKEN` en el repositorio y hacer push a `main`.

**CD:** crear en Jenkins las credenciales `dockerhub-credentials` (usuario y token) y `kubeconfig-minikube` (Secret file), conectar el contenedor de Jenkins a la red de minikube, instalar `kubectl` en él, y crear un job *Pipeline from SCM* apuntando a este repositorio.

## 11. Reflexión sobre eficiencia operativa

**Qué automatiza el pipeline.** Un solo `push` dispara pruebas, análisis estático, revisión de dependencias y escaneo de vulnerabilidades, y un solo clic en Jenkins construye la imagen, la publica y la despliega en Kubernetes con actualización progresiva y verificación. Lo que antes eran pasos manuales y propensos a error quedó definido como código.

**La seguridad detectó algo real y se pudo medir.** Snyk pasó de 6 a 3 hallazgos con un cambio de una línea en `package.json`, y eliminó los dos críticos y el alto. Que dos herramientas reportaran dependencias distintas (Sonar y Snyk usan bases de vulnerabilidades diferentes) muestra por qué conviene más de una. También enseñó a leer un hallazgo en contexto: todos venían de herramientas de prueba y no de producción, y distinguirlo evitó forzar cambios riesgosos, como subir `minimatch` a una versión incompatible.

**El monitoreo exige comprobar, no suponer.** Los dashboards prediseñados salían vacíos y la solución no fue instalar algo más, sino consultar las métricas crudas en Explore y escribir las consultas correctas. El panel de reinicios detectó un evento real (el apagado del equipo) y la alerta se disparó al provocar la falla, lo que prueba que el flujo completo, de la regla al aviso, funciona.

**Errores que enseñaron.** Cuatro incidentes dejaron lecciones concretas:
- Una versión de acción que ya no existía rompió el primer run del CI.
- Dos builds concurrentes de Jenkins compitieron por el mismo despliegue y dejaron una etiqueta inesperada en la evidencia; se resolvió con un build limpio y queda como mejora `disableConcurrentBuilds()`.
- Kubernetes aplicó los manifiestos en orden alfabético y falló por un namespace inexistente; se solucionó numerándolos.
- Jenkins perdió la sesión tras reiniciar el equipo y hubo que recuperar el acceso de administrador, lo que obliga a guardar las credenciales de las herramientas del pipeline.

**Qué mejoraría.**
- Hacer que Trivy y Snyk bloqueen el pipeline ante hallazgos críticos.
- Escanear también la imagen Docker.
- Disparar el CD automáticamente cuando el CI termina en verde.
- Evitar builds concurrentes en Jenkins.
- Usar etiquetas por commit en lugar de `latest` en el manifiesto.
- Actualizar Jenkins y sus plugins.
- Aplicar el dashboard y las alertas desde el pipeline, para que el monitoreo también quede automatizado.
