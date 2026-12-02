pipeline {
    agent any

    environment {
        // Cambia TU_USUARIO por tu usuario de DockerHub
        IMAGE_NAME  = 'josebao/devops-lab-u2'
        IMAGE_TAG   = "${env.BUILD_NUMBER}"
        // Credencial tipo "Username with password" creada en Jenkins
        REGISTRY_CREDENTIALS = 'dockerhub-credentials'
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
    }

    post {
        always {
            sh 'docker logout || true'
        }
        success {
            echo "Imagen publicada: ${IMAGE_NAME}:${IMAGE_TAG}"
        }
        failure {
            echo 'El pipeline de CD fallo. Revisa los logs del stage correspondiente.'
        }
    }
}
