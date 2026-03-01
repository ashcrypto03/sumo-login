use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProofSystem {
    Sp1,
    Noir,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProofRequest {
    pub jwt: String,
    pub session_pubkey: String,
    pub session_expiry: u64,
    pub address_seed: String,
    #[serde(default)]
    pub proof_system: Option<ProofSystem>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProofPayload {
    pub eph_public_key0: String,
    pub eph_public_key1: String,
    pub address_seed: String,
    pub max_epoch: String,
    pub iss_b64_f: String,
    pub iss_index_mod_4: String,
    pub header_f: String,
    pub modulus_f: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProofResponse {
    pub proof: Vec<String>,
    pub public_inputs: Vec<String>,
    pub payload: ProofPayload,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proof_system: Option<ProofSystem>,
}
