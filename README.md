# Laboratorio técnico U2 – CI con GitHub Actions y CD con Jenkins

Fundamentos DevOps · Universidad de La Sabana · 2026  
Autor: José Haider Barreto (JHBOGameDev)  
Repositorio: https://github.com/JHBOGameDev/devops-lab-u2

Aplicación web mínima (Node.js + Express) con dos pipelines:

- **CI en GitHub Actions:** se ejecuta con cada `push` o `pull request` a `main`. Instala dependencias, corre pruebas con cobertura, analiza el código con SonarQube Cloud y escanea vulnerabilidades con Trivy.
- **CD en Jenkins:** clona el repositorio, construye la imagen Docker y la publica en DockerHub.

## 1. Flujo CI/CD

```mermaid
flowchart LR
    A[Desarrollador<br/>git push / PR] --> B[GitHub Actions: CI]
    B --> B1[Checkout]
    B1 --> B2[npm ci]
    B2 --> B3[npm test + cobertura]
    B3 --> B4[SonarQube Cloud<br/>análisis estático]
    B4 --> B5[Trivy<br/>vulnerabilidades]
    B5 --> C[Jenkins: CD]
    C --> C1[Clonar repo]
    C1 --> C2[docker build]
    C2 --> C3[docker push<br/>DockerHub]
```

## 2. Estructura del repositorio

| Archivo | Función |
|---|---|
| `app.js`, `server.js` | Aplicación Express (`/` y `/health`) |
| `app.test.js` | 4 pruebas unitarias con Jest y Supertest |
| `.github/workflows/ci.yml` | Pipeline de CI |
| `Jenkinsfile` | Pipeline de CD (3 stages) |
| `Dockerfile` | Empaquetado de la aplicación |
| `sonar-project.properties` | Configuración de SonarQube Cloud |
| `docs/img/` | Capturas de evidencia |

## 3. Pipeline CI (`ci.yml`)

Se dispara con `push` y `pull_request` sobre `main`.

1. **Checkout** del código (`actions/checkout@v4`, con historial completo para Sonar).
2. **Node.js 20** con caché de npm (`actions/setup-node@v4`).
3. **Instalación de dependencias:** `npm ci`.
4. **Pruebas con cobertura:** `npm test` (Jest).
5. **Análisis estático:** SonarQube Cloud (`sonarqube-scan-action@v5`), activo cuando existe el secreto `SONAR_TOKEN`.
6. **Escaneo de vulnerabilidades:** Trivy (`trivy-action@0.35.0`), severidad HIGH y CRITICAL. Está en modo informativo (`exit-code: '0'`); puede pasarse a `'1'` para bloquear el pipeline.

## 4. Pipeline CD (`Jenkinsfile`)

| Stage | Acción |
|---|---|
| Clonar repositorio | `checkout scm` |
| Construir imagen Docker | `docker build` con etiquetas `BUILD_NUMBER` y `latest` |
| Publicar imagen en DockerHub | `docker login` con credencial `dockerhub-credentials` y `docker push` |

El bloque `post` cierra sesión en el registro (`docker logout`) y reporta éxito o fallo. La imagen se publica como `josebao/devops-lab-u2`.

Jenkins se ejecutó localmente en un contenedor Docker (puerto 8081), con el socket de Docker montado para construir imágenes. Es una configuración de laboratorio, no de producción.

## 5. Herramientas utilizadas y justificación

| Herramienta | Fase | Justificación |
|---|---|---|
| Git / GitHub | Código y versionado | Repositorio central y disparador de los pipelines |
| GitHub Actions | CI | Sin infraestructura que administrar; integrado con el repositorio |
| Jest + Supertest | Pruebas | Estándar en Node.js; prueban la API sin levantar el servidor |
| SonarQube Cloud | Calidad y seguridad | Análisis estático gratuito para repositorios públicos; mide cobertura y dependencias |
| Trivy | Seguridad | Detecta vulnerabilidades en dependencias y configuración |
| Docker | Empaquetado | Imagen inmutable y reproducible entre ambientes |
| Jenkins | CD | Orquestación administrable y extensible; permite definir el despliegue como código |
| DockerHub | Registro | Registro público y simple; la guía del laboratorio pide DockerHub «o similar» |

## 6. Evidencias

### 6.1 Historial de ejecuciones de CI

![Historial de ejecuciones](docs/img/01-actions-historial.png)

| # | Commit | Resultado | Qué pasó |
|---|---|---|---|
| 1 | Lab U2: CI con GitHub Actions y CD con Jenkins | Fallo (5 s) | El tag `trivy-action@0.28.0` ya no existía en el repositorio de la acción |
| 2 | Corregir versión de trivy-action | Verde | Se cambió a `0.35.0`; CI completo |
| 3 | Configurar SonarQube Cloud | Verde | Análisis estático integrado al pipeline |
| 4 | Deshabilitar cabecera X-Powered-By | Verde | Corrección del hallazgo de seguridad |
| 5 | Configurar usuario de DockerHub en Jenkinsfile | Fallo | Error de sintaxis en `app.test.js`; el CI lo detectó en pocos segundos |
| 6 | Corregir sintaxis de app.test.js | Verde | CI restablecido |

![Job con todos los pasos](docs/img/02-actions-job-pasos.png)

### 6.2 Análisis estático (SonarQube Cloud)

| Métrica | Antes (`a228d58`) | Después (`d48d8c6`) |
|---|---|---|
| Security issues | 1 (calificación B) | 0 (calificación A) |
| Cobertura | 63,6 % (7 de 11 líneas) | 66,7 % (8 de 12 líneas) |
| Quality gate | Passed | Passed |
| Dependency risks | 3 (C) | 3 (C, documentados) |

![SonarQube antes](docs/img/03-sonar-antes.png)
![SonarQube después](docs/img/04-sonar-despues.png)
![Issue de seguridad](docs/img/05-sonar-issue-xpoweredby.png)
![Dependency risks](docs/img/06-sonar-dependency-risks.png)

### 6.3 Escaneo con Trivy

![Paso de Trivy](docs/img/07-trivy.png)

### 6.4 Jenkins

![Stage View de Jenkins](docs/img/08-jenkins-stages.png)
![Console Output](docs/img/09-jenkins-console.png)
![Imagen en DockerHub](docs/img/10-dockerhub.png)

El build #1 terminó en `SUCCESS`: construyó `josebao/devops-lab-u2:1` y `:latest` y los publicó en DockerHub (digest `sha256:4ca25160…6419`). En la imagen, `npm ci --omit=dev` no reportó vulnerabilidades en las dependencias de producción.

## 7. Informe de seguridad

**Hallazgo corregido.** SonarQube Cloud reportó 1 issue de severidad baja en `app.js`: Express expone por defecto su versión mediante la cabecera `X-Powered-By`, lo que facilita el reconocimiento de la tecnología por parte de un atacante. Se corrigió con `app.disable('x-powered-by')` y se agregó una prueba que verifica que la cabecera no se envíe. Tras el siguiente análisis, la calificación de seguridad pasó de B a A.

**Riesgos de dependencias documentados.**

| Paquete | Versión | Severidad | Identificador | Observación |
|---|---|---|---|---|
| minimatch | 3.1.5 | Medium (CVSS 6.9) | CVE-2026-118764 | Consumo asimétrico de recursos |
| picomatch | 2.3.2 | Info | CVE-2026-112366 | CVE retirado (*withdrawn*) |
| braces | 3.0.3 | Info | CVE-2026-93687 | CVE retirado (*withdrawn*) |

Los tres son dependencias transitivas de desarrollo (provienen de Jest). No llegan a la imagen de producción porque el `Dockerfile` instala con `npm ci --omit=dev`. Dos de los tres CVE figuran como retirados y el tercero afecta solo a herramientas de prueba, por lo que se consideran riesgo aceptado. Como mejora futura, conviene revisar `npm audit` y actualizar Jest cuando haya versiones corregidas.

**Cobertura.** La cobertura en SonarQube es 66,7 % porque `server.js` (el arranque con `listen`) no se prueba: Jest solo carga `app.js`. Se mantuvo así de forma deliberada; una alternativa habitual es excluir el archivo de arranque con `sonar.coverage.exclusions`.

## 8. Cómo reproducirlo

### GitHub Actions
1. Crea el repositorio y sube los archivos.
2. En SonarQube Cloud importa el repo y desactiva el análisis automático (método *With GitHub Actions*).
3. Copia la organización y la clave del proyecto en `sonar-project.properties`.
4. Crea el secreto `SONAR_TOKEN` en *Settings → Secrets and variables → Actions*.
5. Haz push a `main` y revisa la pestaña **Actions**.

### Jenkins (local con Docker)
1. Construye la imagen de Jenkins con el cliente de Docker y arráncala montando `docker.sock`.
2. Crea la credencial *Username with password* con id `dockerhub-credentials` (usuario de DockerHub y un token con permisos Read & Write).
3. Crea un job *Pipeline from SCM* apuntando a este repositorio, rama `main` y script `Jenkinsfile`.
4. Ejecuta **Build Now**.

### Ejecución local de la aplicación
```bash
npm install
npm test
npm start          # http://localhost:8080
docker build -t devops-lab-u2 .
docker run -p 8080:8080 devops-lab-u2
```

## 9. Reflexión sobre eficiencia operativa

**Qué automatiza el pipeline.** Cada `push` dispara de forma automática la instalación, las pruebas, el análisis estático y el escaneo de vulnerabilidades, sin intervención manual. El historial de ejecuciones lo demuestra: el error de sintaxis de la ejecución #5 se detectó en 18 segundos, antes de que el cambio pudiera llegar a una imagen o a un despliegue. Del mismo modo, el fallo de la ejecución #1 mostró que las dependencias del propio pipeline (versiones de acciones) también son una fuente de riesgo y deben fijarse y verificarse.

**El valor de la seguridad temprana.** SonarQube Cloud señaló un problema real, aunque de baja severidad, y la corrección tomó una línea y una prueba. Detectarlo en el CI cuesta mucho menos que encontrarlo en producción. A la vez, el análisis de dependencias enseñó que no todo hallazgo exige acción inmediata: separar dependencias de desarrollo de las de producción permitió documentar tres riesgos sin bloquear la entrega.

**Calidad y cobertura.** El Quality gate en *Passed* no equivale a una cobertura completa. La cobertura de 66,7 % deja a la vista que el archivo de arranque no se prueba; ver el número, y no solo el check verde, es lo que permite decidir si se acepta o se mejora.

**Separación entre CI y CD.** Mantener CI en GitHub Actions y CD en Jenkins permitió comparar dos modelos: uno administrado, sin infraestructura propia, y otro autoadministrado, más flexible pero con costo de montaje (imagen de Jenkins con Docker, credenciales, permisos del socket). Para equipos pequeños, el primero reduce la carga operativa; el segundo se justifica cuando se necesita control sobre el entorno de despliegue.

**Qué mejoraría.** Hacer que Trivy bloquee el pipeline ante vulnerabilidades críticas, escanear también la imagen Docker (no solo el código), disparar el CD de Jenkins automáticamente cuando el CI termina en verde y, en la Unidad 3, desplegar en Kubernetes y agregar monitoreo con Prometheus y Grafana.
