pipeline {
    agent any

    environment {
        // La imagen conserva el nombre del laboratorio U2
        IMAGE_NAME           = 'josebao/devops-lab-u2'
        IMAGE_TAG            = "${env.BUILD_NUMBER}"
        // Credenciales creadas en Jenkins
        REGISTRY_CREDENTIALS = 'dockerhub-credentials'
        KUBE_CREDENTIALS     = 'kubeconfig-minikube'
        K8S_NAMESPACE        = 'devops-lab'
    }

    stages {
        stage('Clonar repositorio') {
            steps {
                checkout scm
            }
        }

        stage('Construir imagen Docker') {
            steps {
                sh 'docker build -t $IMAGE_NAME:$IMAGE_TAG -t $IMAGE_NAME:latest .'
            }
        }

        stage('Publicar imagen en DockerHub') {
            steps {
                withCredentials([usernamePassword(
                    credentialsId: env.REGISTRY_CREDENTIALS,
                    usernameVariable: 'REGISTRY_USER',
                    passwordVariable: 'REGISTRY_PASS')]) {
                    sh '''
                        echo "$REGISTRY_PASS" | docker login -u "$REGISTRY_USER" --password-stdin
                        docker push $IMAGE_NAME:$IMAGE_TAG
                        docker push $IMAGE_NAME:latest
                    '''
                }
            }
        }

        stage('Desplegar en Kubernetes') {
            steps {
                withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                    sh '''
                        kubectl apply -f k8s/
                        kubectl set image deployment/devops-lab-app app=$IMAGE_NAME:$IMAGE_TAG -n $K8S_NAMESPACE
                        kubectl rollout status deployment/devops-lab-app -n $K8S_NAMESPACE --timeout=180s
                    '''
                }
            }
        }

        stage('Verificar despliegue') {
            steps {
                withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                    sh '''
                        kubectl get pods,svc -n $K8S_NAMESPACE
                        kubectl get deployment devops-lab-app -n $K8S_NAMESPACE -o jsonpath='{.spec.template.spec.containers[0].image}{"\\n"}'
                    '''
                }
            }
        }
    }

    post {
        always {
            sh 'docker logout || true'
        }
        success {
            echo "Desplegado en Kubernetes: ${IMAGE_NAME}:${IMAGE_TAG}"
        }
        failure {
            echo 'El pipeline de CD fallo. Revisa los logs del stage correspondiente.'
        }
    }
}
